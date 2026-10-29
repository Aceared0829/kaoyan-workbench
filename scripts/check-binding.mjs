import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { parseBindingFile, resolveBoundWorkspace } from '../lib/core/binding.js'

/**
 * 实机自检：读真实的控制层文件，检查绑定能不能解析、匹配是否正确。
 *
 * 这不是单元测试（跑的时候依赖本机状态），是「装完插件后确认它认得我的绑定」用的。
 * 跑法：node ./scripts/check-binding.mjs
 *
 * 控制层目录默认取当前用户的 `~/.dsh/profiles/desktop/.kaoyan-control`，
 * 换了 profile 名或数据目录时用环境变量 KAOYAN_CONTROL_DIR 覆盖。
 */
const controlDir =
  process.env.KAOYAN_CONTROL_DIR ?? join(homedir(), '.dsh', 'profiles', 'desktop', '.kaoyan-control')
const file = `${controlDir}/bindings.json`

let raw
try {
  raw = readFileSync(file, 'utf8')
} catch (e) {
  console.log(`✗ 读不到绑定文件：${file}`)
  console.log(`  ${e instanceof Error ? e.message : String(e)}`)
  process.exit(1)
}

const parsed = parseBindingFile(JSON.parse(raw))
console.log(`绑定文件：${file}`)
console.log(`schema：${parsed.schema}`)
console.log(`绑定数：${parsed.workspaces.length}`)
for (const b of parsed.workspaces) console.log(`  - ${b.path}  （绑定于 ${b.boundAt}）`)

const cases = [
  { cwd: 'D:\\考研学习', want: true, why: '绑定目录本身' },
  { cwd: 'D:\\考研学习\\408-计算机学科专业基础', want: true, why: '子目录' },
  { cwd: 'd:/考研学习/数学-数二', want: true, why: '斜杠/大小写归一' },
  { cwd: 'D:\\MotionWeaver', want: false, why: '工程工作区' },
  { cwd: 'C:\\Work\\another-project', want: false, why: '另一处工程目录' },
  { cwd: 'D:\\考研学习2', want: false, why: '同前缀的隔壁目录' },
]

console.log('\n匹配自检：')
let failures = 0
for (const c of cases) {
  const hit = resolveBoundWorkspace(c.cwd, parsed.workspaces)
  const got = hit !== null
  const ok = got === c.want
  if (!ok) failures++
  console.log(`  ${ok ? '✓' : '✗'} ${c.cwd}  → ${got ? `命中 ${hit.path}` : '不命中'}   （期望${c.want ? '命中' : '不命中'}：${c.why}）`)
}

if (failures > 0) {
  console.log(`\n${failures} 项不符合预期`)
  process.exit(1)
}
console.log('\n全部符合预期')
