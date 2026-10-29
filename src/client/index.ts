import { createElement } from 'react'
import { KaoyanPanelSafe } from './panel.js'
import { createHttpBridge } from './bridge.js'
import { PANEL_CSS } from './styles.js'
import { IconBook } from './icons.js'

/**
 * Client 侧入口：同时挂到左侧栏与右侧栏。
 *
 * ── 左侧栏（主要入口，一定能看见）──
 *   1. ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ id, order, label }, Icon))
 *      —— 左栏那一列图标按钮；id 就是主面板的 key
 *   2. ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: id }, Panel))
 *      —— 点图标后在中间主区域渲染的内容
 *
 * ── 右侧栏（次要入口，作为可添加的 tab）──
 *   3. ctx.sidebarRightTabs.register({ id, kind, title, guide })
 *   4. ctx.slots.inject('sidebar.right.pane.tab', ...)  +  .title
 *
 * 之前只有 3/4，所以左侧栏完全看不到入口；右侧栏那边则需要用户先手动
 * 从「+」菜单添加，容易误以为「插件没装上」。
 *
 * 必需服务只有 slots；sidebarRightTabs 与 locale 都软取——缺任何一个都
 * 不影响另一个入口工作。
 */

export const name = 'kaoyan-workbench'

/** 必需服务：slots 是所有 UI 挂载点。 */
export const inject = ['slots']

/** 本地化命名空间 */
const NS = 'kaoyan-workbench'
/** 左侧栏面板 id，同时也是 main 槽的 key */
const PANEL_ID = 'kaoyan-workbench'
/** 右侧栏 tab 的 id 与 kind */
const TAB_ID = 'kaoyan-workbench'
const TAB_KIND = 'kaoyan-workbench'

export interface ClientCtx {
  slots: {
    inject: (slot: string, callback: () => unknown) => unknown
    register: (descriptor: Record<string, unknown>, render: (props: any) => any) => unknown
  }
  sidebarRightTabs?: {
    register: (definition: Record<string, unknown>) => (() => void) | void
  }
  reflect?: { get: (name: string) => any }
  locale?: { bind: (ns: string) => (k: string) => string }
  effect?: (fn: () => unknown, label?: string) => unknown
  logger?: { info?: (m: string) => void; warn?: (m: string) => void }
}

export function apply(ctx: ClientCtx): void {
  const slots = ctx?.slots
  if (!slots) {
    ctx?.logger?.warn?.('[kaoyan] 没有 slots 服务，面板未注册')
    return
  }

  // 标题来源：有 locale 就用 locale，没有就硬中文
  let t: ((k: string) => string) | undefined
  try {
    const locale = ctx.locale ?? ctx.reflect?.get?.('locale')
    if (locale && typeof locale.bind === 'function') t = locale.bind(NS)
  } catch {
    t = undefined
  }
  const translate = (key: string, fallback: string) => {
    try {
      const v = t?.(key)
      return typeof v === 'string' && v !== '' && v !== key ? v : fallback
    } catch {
      return fallback
    }
  }
  const titleOf = () => translate('tab.title', '考研工作台')
  const descOf = () => translate('tab.description', '错题本、今日进度、复习提醒')

  const bridge = createHttpBridge({
    getService: (serviceName) => {
      try {
        return ctx.reflect?.get?.(serviceName)
      } catch {
        return undefined
      }
    },
  })

  /** 面板本体：左右两侧共用同一个组件与同一份数据 */
  const render = () => {
    const styleTag = createElement('style', { dangerouslySetInnerHTML: { __html: PANEL_CSS } })
    const body = createElement(KaoyanPanelSafe, { bridge })
    return createElement(
      'div',
      { style: { height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 } },
      styleTag,
      body,
    )
  }

  // 全部注册放进一个 effect：卸载 / HMR 时按 disposer 干净回收
  const register = () => {
    const disposers: Array<() => void> = []
    const push = (d: unknown) => {
      if (typeof d === 'function') disposers.push(d as () => void)
    }
    const problems: string[] = []

    // ── 左侧栏：图标按钮 ──
    try {
      push(
        slots.inject('sidebar.panellist', () =>
          slots.register(
            {
              name: 'sidebar.panellist',
              id: PANEL_ID,
              order: 30,
              label: titleOf,
            },
            // 左栏图标：owner props 给 size 与 active
            (props: { size?: number; active?: boolean }) =>
              createElement(IconBook, { size: props?.size ?? 20 }),
          ),
        ),
      )
    } catch (e) {
      problems.push('sidebar.panellist: ' + String(e))
    }

    // ── 左侧栏：点图标后主区域的面板 ──
    try {
      push(
        slots.inject('main', () =>
          slots.register(
            {
              name: 'main',
              key: PANEL_ID,
              locale: NS,
            },
            render,
          ),
        ),
      )
    } catch (e) {
      problems.push('main: ' + String(e))
    }

    // ── 右侧栏：tab 类型（软取，缺 sidebarRightTabs 就跳过）──
    let tabs: ClientCtx['sidebarRightTabs']
    try {
      tabs = ctx.sidebarRightTabs ?? ctx.reflect?.get?.('sidebarRightTabs')
    } catch {
      tabs = undefined
    }
    if (tabs && typeof tabs.register === 'function') {
      try {
        push(
          tabs.register({
            id: TAB_ID,
            kind: TAB_KIND,
            title: titleOf,
            guide: [
              {
                id: 'open',
                order: 60,
                title: titleOf,
                description: descOf,
              },
            ],
          }),
        )
        push(
          slots.inject('sidebar.right.pane.tab', () =>
            slots.register({ name: 'sidebar.right.pane.tab', key: TAB_ID, locale: NS }, render),
          ),
        )
        push(
          slots.inject('sidebar.right.pane.tab.title', () =>
            slots.register({ name: 'sidebar.right.pane.tab.title', key: TAB_ID }, () =>
              createElement('span', null, titleOf()),
            ),
          ),
        )
      } catch (e) {
        problems.push('sidebar right tab: ' + String(e))
      }
    } else {
      ctx?.logger?.info?.('[kaoyan] 没有 sidebarRightTabs，跳过右侧栏入口（左侧栏仍可用）')
    }

    if (problems.length > 0) {
      ctx?.logger?.warn?.('[kaoyan] 部分入口注册失败：' + problems.join(' | '))
    }
    ctx?.logger?.info?.(`[kaoyan] 入口已注册：左侧栏 + 右侧栏，共 ${disposers.length} 项`)

    return () => {
      for (const d of disposers) {
        try {
          d()
        } catch {
          /* ignore */
        }
      }
    }
  }

  try {
    ctx.effect?.(register, 'kaoyan: entries')
  } catch (e) {
    ctx?.logger?.warn?.(`[kaoyan] effect 注册失败，直接注册：${String(e)}`)
    register()
  }
}

export { KaoyanPanelSafe }
