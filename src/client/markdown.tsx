import { createElement, useMemo } from 'react'

/**
 * 知识点正文的渲染器：**和 DSH 聊天里的助手回复用同一套 Markdown 渲染器**，
 * 并且支持 ```dsh-ui 围栏（genUI）。
 *
 * 为什么这样做：
 * - 用户的要求是「知识点的 Markdown 渲染跟 DSH Agent 输出聊天会话的 Markdown 一致」，
 *   所以不能自己写一套简易解析，必须直接复用 DSH 的 `MarkdownText`。
 * - `@deepseek-ai/dsh-client-ui-primitives` 在 DSH 的 PLATFORM_MODULES 静态表里，
 *   第三方 client bundle 可以直接 `require` 到它（见 packages/client/web/src/platform.ts），
 *   不需要额外打包 React 组件。
 *
 * genUI 的实现方式：
 * - GenUI 在聊天里是通过**观察 DOM 里的 `dsh-ui` 代码块**、并在旁边挂载渲染器实现的
 *   （见 genui 的 dom-fence.ts）。那是「整段回复」级别的接入。
 * - 我们这里是单条知识点的正文，粒度小得多，所以用 genui 提供的**显式嵌入接口**
 *   `GenuiBlock`（`@changfenhuang/dsh-genui/embed`）更直接：
 *   自己把正文按围栏切开，文本段交给 MarkdownText，围栏段交给 GenuiBlock。
 *
 * 降级策略（很重要）：
 * - DSH 的 MarkdownText 或 genui 任何一个不可用（用户没装 genui / 换了 profile），
 *   都要退化成可读的纯文本 + 代码块，**不能白屏**。
 * - 这些依赖全部是软取：只在渲染时尝试 require，失败就走降级分支。
 */

/** 与 genui 的 GenuiSpec 对齐的最小形状（避免硬依赖它的类型包）。 */
type GenuiSpec = Record<string, unknown>

/**
 * 任意可渲染的 React 组件。
 *
 * 故意用 `any` 而不是 `ComponentType`：
 * `MarkdownText` 是 `React.memo` 包装的（运行时是 object 不是 function），
 * 用函数签名标注类型会在类型层面撒谎，也会诱导下一处代码又写成 typeof function。
 */
type AnyComponent = any

interface PrimitivesApi {
  MarkdownText?: AnyComponent
}

interface GenuiEmbedApi {
  GenuiBlock?: AnyComponent
  processGenuiSpec?: (raw: unknown) => { ok: boolean; spec?: GenuiSpec; diagnostics?: unknown }
  isRenderableProcess?: (result: unknown) => boolean
}

/** Markdown 界面文案：和 DSH 聊天保持一致的用词。 */
const MARKDOWN_LABELS = {
  code: { copyLabel: '复制', copiedLabel: '已复制' },
  footnotes: '脚注',
}

/**
 * 判断一个导出值能不能当 React 组件用。
 *
 * **不能用 `typeof x === 'function'`**：`React.memo()` / `React.forwardRef()`
 * 返回的是 `{ $$typeof: Symbol(react.memo), type, compare }` 这样的 **object**，
 * 不是函数。用 function 判断会永远为 false，静默走降级分支——
 * 这正是「知识点正文显示成 Markdown 源码」的原因。
 *
 * 真正能渲染的组件有三种形态：
 * 1. 普通函数组件 / 类组件        → typeof 'function'
 * 2. memo / forwardRef 包装       → typeof 'object' 且带 $$typeof
 * 3. lazy 组件                    → typeof 'object' 且带 $$typeof
 */
function isComponent(value: unknown): boolean {
  if (typeof value === 'function') return true
  if (typeof value === 'object' && value !== null) {
    // React 的 elementType 标记（memo / forwardRef / lazy / context）
    return '$$typeof' in (value as Record<string, unknown>)
  }
  return false
}

/** 供测试使用：同一个判断，不经过 require。 */
export { isComponent }

/**
 * 尝试取 DSH 的 Markdown 渲染器。
 * 取不到（或形状不对）返回 undefined，由调用方降级成纯文本。
 */
function loadPrimitives(): PrimitivesApi | undefined {
  try {
    // esbuild 的 external 会保留成 require('...')，由 DSH 的模块表解析。
    const mod = require('@deepseek-ai/dsh-client-ui-primitives') as PrimitivesApi | undefined
    return mod && isComponent(mod.MarkdownText) ? mod : undefined
  } catch {
    return undefined
  }
}

/** 尝试取 genui 的显式嵌入组件（用户没装 genui 时返回 undefined）。 */
function loadGenui(): GenuiEmbedApi | undefined {
  try {
    const mod = require('@changfenhuang/dsh-genui/embed') as GenuiEmbedApi | undefined
    return mod && isComponent(mod.GenuiBlock) ? mod : undefined
  } catch {
    return undefined
  }
}

/** 一段正文被切成若干段：普通 Markdown，或一个 ```dsh-ui 围栏。 */
type Segment =
  | { kind: 'md'; text: string }
  | { kind: 'genui'; raw: string; index: number }

const FENCE_RE = /^```dsh-ui[ \t]*\r?\n([\s\S]*?)^```[ \t]*$/gm

/** 把正文按 ```dsh-ui 围栏切开。围栏外仍是普通 Markdown。 */
export function splitGenuiFences(source: string): Segment[] {
  const out: Segment[] = []
  let last = 0
  let index = 0
  FENCE_RE.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = FENCE_RE.exec(source)) !== null) {
    const before = source.slice(last, m.index)
    if (before.trim() !== '') out.push({ kind: 'md', text: before })
    out.push({ kind: 'genui', raw: m[1] ?? '', index: index++ })
    last = m.index + m[0].length
  }
  const rest = source.slice(last)
  if (rest.trim() !== '') out.push({ kind: 'md', text: rest })
  return out
}

/** 解析围栏里的 JSON；坏 JSON 返回 undefined，由调用方降级成代码块。 */
function parseSpec(raw: string): GenuiSpec | undefined {
  try {
    const v = JSON.parse(raw.trim())
    return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as GenuiSpec) : undefined
  } catch {
    return undefined
  }
}

/** 极简纯文本降级：保留换行，不解析任何语法。 */
function PlainText({ text }: { text: string }) {
  return createElement(
    'div',
    { className: 'kw-md-fallback' },
    text.split('\n').map((line, i) =>
      createElement('div', { key: i, className: line.trim() === '' ? 'kw-md-blank' : undefined }, line === '' ? '\u00a0' : line),
    ),
  )
}

/** 围栏解析失败或 genui 不可用时，原样显示成代码块。 */
function RawFence({ raw }: { raw: string }) {
  return createElement(
    'pre',
    { className: 'kw-md-code' },
    createElement('code', null, raw.trim()),
  )
}

/**
 * 渲染一段知识点正文。
 *
 * @param props.text 正文源码（Markdown，可含 ```dsh-ui 围栏）
 * @param props.onGenuiAction 围栏内组件触发交互时的回调；不传则组件只读
 * @param props.stateKeyPrefix 交互状态的持久化前缀，默认按知识点 id
 */
export function NoteMarkdown({
  text,
  onGenuiAction,
  stateKeyPrefix = 'kw-note',
}: {
  text: string
  onGenuiAction?: (action: string, payload: Record<string, unknown>) => void
  stateKeyPrefix?: string
}) {
  const segments = useMemo(() => splitGenuiFences(text), [text])
  const primitives = useMemo(() => loadPrimitives(), [])
  const genui = useMemo(() => loadGenui(), [])

  const renderMarkdown = (md: string, key: string) => {
    if (primitives?.MarkdownText) {
      return createElement(primitives.MarkdownText, {
        key,
        text: md,
        labels: MARKDOWN_LABELS,
        variant: 'body',
      })
    }
    return createElement(PlainText, { key, text: md })
  }

  if (segments.length === 0) return null

  return createElement(
    'div',
    { className: 'kw-md' },
    segments.map((seg, i) => {
      if (seg.kind === 'md') return renderMarkdown(seg.text, 'md' + i)

      const spec = parseSpec(seg.raw)
      if (!spec || !genui?.GenuiBlock) {
        return createElement(RawFence, { key: 'raw' + i, raw: seg.raw })
      }
      return createElement(
        'div',
        { className: 'kw-genui', key: 'genui' + i },
        createElement(genui.GenuiBlock, {
          spec,
          stateKey: `${stateKeyPrefix}#${seg.index}`,
          animateEntrance: true,
          ...(onGenuiAction ? { onAction: onGenuiAction } : {}),
        }),
      )
    }),
  )
}

/** 面板与预览用：知识库正文是否含有 genUI 围栏（用于决定要不要提示）。 */
export function hasGenuiFence(text: string): boolean {
  FENCE_RE.lastIndex = 0
  return FENCE_RE.test(text)
}
