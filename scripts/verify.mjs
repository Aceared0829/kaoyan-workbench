/**
 * 一键验收：测试 + 类型检查 + 构建 + host 冒烟 + 产物检查。
 * 任何一步失败即非零退出。
 */
import { spawnSync } from 'node:child_process'
import { existsSync, statSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const node = process.execPath
const results = []

function run(label, args, opts = {}) {
  const r = spawnSync(node, args, { cwd: root, encoding: 'utf8', ...opts })
  const ok = r.status === 0
  results.push({ label, ok, out: (r.stdout || '') + (r.stderr || '') })
  return ok
}

run('单元测试', [resolve(root, 'node_modules/vitest/vitest.mjs'), 'run'])
run('类型检查', [resolve(root, 'node_modules/typescript/bin/tsc'), '-p', 'tsconfig.client.json'])
run('构建 host', [resolve(root, 'node_modules/typescript/bin/tsc'), '-p', 'tsconfig.json'])
run('构建 client', [resolve(root, 'scripts/build-client.mjs')])
run('host 冒烟', [resolve(root, 'scripts/smoke-host.mjs')])
// 预览是 renderToStaticMarkup 的静态快照，状态没注入会静默降级成「未绑定」，
// 所以每次验收都重新生成并检查两种绑定状态。
run('构建预览', [resolve(root, 'node_modules/typescript/bin/tsc'), '-p', 'tsconfig.preview.json'])
run('生成预览 HTML', [resolve(root, 'preview-out/preview/build.js')])
run('预览状态检查', [resolve(root, 'scripts/check-preview.mjs')])

// 产物检查
const artifacts = [
  ['lib/index.js', 'host 入口'],
  ['lib/index.d.ts', 'host 类型'],
  ['lib/client.js', 'client bundle'],
  ['lib/core/binding.js', '绑定核心'],
  ['lib/core/workspace.js', '路径核心'],
  ['skills/kaoyan-workbench/SKILL.md', 'skill'],
  ['cordis.patch.yml', 'bundle patch'],
  ['package.json', '清单'],
]
const missing = []
for (const [rel, label] of artifacts) {
  const p = resolve(root, rel)
  if (!existsSync(p)) missing.push(label + ' (' + rel + ')')
}
results.push({ label: '产物齐全', ok: missing.length === 0, out: missing.join(', ') })

// client bundle 格式检查
const clientJs = existsSync(resolve(root, 'lib/client.js'))
  ? (await import('node:fs')).readFileSync(resolve(root, 'lib/client.js'), 'utf8')
  : ''
const fmtOk = clientJs.includes('__ModuleLoader__.load') && clientJs.includes('kaoyan-workbench')
results.push({ label: 'client bundle 格式（ModuleLoader）', ok: fmtOk, out: fmtOk ? '' : '缺 __ModuleLoader__.load 外壳' })

console.log('\n' + '='.repeat(52))
for (const r of results) {
  console.log((r.ok ? '  PASS  ' : '  FAIL  ') + r.label + (r.ok ? '' : '\n         ' + r.out.split('\n').slice(0, 6).join('\n         ')))
}
const failed = results.filter((r) => !r.ok)
console.log('='.repeat(52))
console.log('结果：' + (results.length - failed.length) + ' / ' + results.length + ' 通过')
process.exit(failed.length === 0 ? 0 : 1)
