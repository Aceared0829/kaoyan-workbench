/**
 * 把 client 侧代码打成 DSH 能加载的 bundle。
 *
 * DSH 的 client bundle 约定：
 *   window.__ModuleLoader__.load({ id, factory })
 *   factory(require) 返回 module.exports，其中要有 { name, inject, apply }。
 *
 * 这里用 esbuild 打出 CJS，再包一层 ModuleLoader 外壳。
 * react / react-dom / @deepseek-ai/* 不打包（由宿主提供）。
 */
import { build } from 'esbuild'
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')

const candidates = [
  resolve(root, 'src/client/index.tsx'),
  resolve(root, 'src/client/index.ts'),
]
const entry = candidates.find((p) => existsSync(p))
if (!entry) {
  console.error('[build-client] 找不到 client 入口：' + candidates.join(' | '))
  process.exit(1)
}

const outDir = resolve(root, 'lib')
const outFile = resolve(outDir, 'client.js')

const result = await build({
  entryPoints: [entry],
  bundle: true,
  format: 'cjs',
  platform: 'browser',
  target: ['es2022'],
  write: false,
  minify: false,
  sourcemap: false,
  jsx: 'transform',
  external: [
    'react',
    'react-dom',
    '@deepseek-ai/*',
    // DSH 的 Markdown 渲染器：在 PLATFORM_MODULES 静态表里，
    // 第三方 bundle 直接 require 就能拿到聊天用的同一套渲染。
    '@deepseek-ai/dsh-client-ui-primitives',
    '@deepseek-ai/dsh-client-ui-primitives/*',
    // genUI 的显式嵌入接口（用户没装 genui 时 require 会抛，代码里已兜住）
    '@changfenhuang/dsh-genui/embed',
  ],
  loader: { '.tsx': 'tsx', '.ts': 'ts' },
  define: { 'process.env.NODE_ENV': '"production"' },
  logLevel: 'warning',
})

const code = result.outputFiles[0].text
const id = 'kaoyan-workbench'

const header = [
  '/**',
  ' * kaoyan-workbench client bundle（由 scripts/build-client.mjs 生成，不要手改）',
  ' */',
  'window.__ModuleLoader__.load({',
  '  id: ' + JSON.stringify(id) + ',',
  '  factory: function (require) {',
  '    var module = { exports: {} };',
  '    var exports = module.exports;',
  '    (function (module, exports, require) {',
].join('\n')

const footer = [
  '    })(module, exports, require);',
  '    return module.exports;',
  '  }',
  '});',
  '',
].join('\n')

mkdirSync(outDir, { recursive: true })
writeFileSync(outFile, header + code + footer, 'utf8')
console.log('[build-client] 写出 ' + outFile + '（' + Buffer.byteLength(header + code + footer, 'utf8') + ' bytes）')