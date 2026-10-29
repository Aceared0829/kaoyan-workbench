/**
 * 模拟 DSH 的 __ModuleLoader__ 执行客户端 bundle，
 * 用假的 react / slots / sidebarRightTabs 验证 apply() 不炸。
 */
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const code = readFileSync(resolve(root, 'lib/client.js'), 'utf8')

// 假的 react：提供 createElement / Component / hooks
const fakeReact = {
  createElement: (type, props, ...children) => ({ type, props, children }),
  Component: class {
    constructor(props) { this.props = props; this.state = {} }
    setState(s) { this.state = { ...this.state, ...s } }
  },
  useState: (init) => [typeof init === 'function' ? init() : init, () => {}],
  useEffect: () => {},
  useCallback: (fn) => fn,
  useMemo: (fn) => fn(),
  Fragment: 'Fragment',
}
const fakeJsx = {
  jsx: (type, props) => ({ type, props }),
  jsxs: (type, props) => ({ type, props }),
  Fragment: 'Fragment',
}

const requireShim = (id) => {
  if (id === 'react') return { default: fakeReact, ...fakeReact }
  if (id === 'react/jsx-runtime') return fakeJsx
  if (id === 'react-dom') return {}
  throw new Error('未提供的外部模块: ' + id)
}

let loaded = null
globalThis.window = {
  __ModuleLoader__: {
    load({ id, factory }) {
      loaded = { id, exports: factory(requireShim) }
    },
  },
}

// 执行 bundle
try {
  new Function(code)()
} catch (e) {
  console.error('FAIL 执行 bundle 抛错:', e.message)
  process.exit(1)
}

if (!loaded) { console.error('FAIL 没有调用 __ModuleLoader__.load'); process.exit(1) }
console.log('OK bundle 已加载, id =', loaded.id)

const exp = loaded.exports
console.log('OK 导出:', Object.keys(exp).join(', '))
if (exp.name !== 'kaoyan-workbench') console.error('FAIL name 不对:', exp.name)
if (typeof exp.apply !== 'function') { console.error('FAIL apply 不是函数'); process.exit(1) }
console.log('OK inject =', JSON.stringify(exp.inject))

// 假 ctx
const registered = { tabs: [], slots: [], effects: [] }
const ctx = {
  logger: { info: (m) => console.log('  [log]', m), warn: (m) => console.log('  [warn]', m) },
  slots: {
    inject: (slot, fn) => { registered.slots.push(slot); return fn() },
    register: (desc, render) => { registered.tabs.push({ ...desc, render }); return () => {} },
  },
  sidebarRightTabs: {
    register: (desc) => { registered.tabs.push({ kind: 'rightTab', ...desc }); return () => {} },
  },
  locale: { bind: () => (k) => k },
  // 真 Cordis 的 ctx.effect(fn, label) 会立刻执行 fn，并保留它返回的 disposer。
  effect: (fn, label) => {
    const dispose = fn()
    registered.effects.push({ label, dispose })
    return dispose
  },
}

try {
  exp.apply(ctx)
} catch (e) {
  console.error('FAIL apply 抛错:', e.message, e.stack?.split('\n').slice(0, 4).join('\n'))
  process.exit(1)
}

console.log('OK apply 无异常')
console.log('  注册的 slots:', registered.slots.join(', ') || '(无)')
console.log('  注册的 tabs 数量:', registered.tabs.length)
for (const t of registered.tabs) console.log('    -', t.kind || t.name, '| key/id:', t.key || t.id)

// 尝试渲染
const panes = registered.tabs.filter((t) => t.name === 'sidebar.right.pane.tab')
if (panes.length === 0) { console.error('FAIL 没有注册 pane.tab'); process.exit(1) }
try {
  const out = panes[0].render({})
  console.log('OK 渲染成功，返回类型:', typeof out, out?.type || '')
} catch (e) {
  console.error('FAIL 渲染抛错:', e.message)
  process.exit(1)
}

console.log('\n全部通过')