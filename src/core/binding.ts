/**
 * 工作区绑定：插件只服务「被绑定的那一个（或几个）工作区」里的会话。
 *
 * ── 为什么绑定信息不放在工作区里 ──
 *
 * 因为它决定的是「去哪里找数据」。要是绑定信息本身也存在工作区里，
 * 就变成「先要知道绑定才能找到绑定」的循环——插件启动时根本不知道该读哪个目录。
 *
 * 所以分两层：
 *
 * - **控制层**：绑定列表，存在 DSH profile 目录下（跟着用户走，不跟着工作区走）
 * - **数据层**：`.kaoyan/`，存在被绑定的工作区里（跟着工作区走，可备份可迁移）
 *
 * 这样换机器只要重新绑一次目录；换工作区只要改绑定；
 * 而知识库、错题本、配置这些真正的内容永远在工作区里，能直接看、直接改、直接 Git。
 *
 * ── 绑定的语义 ──
 *
 * 绑定了 `D:\考研学习` 之后：
 * - `D:\考研学习` 及其所有子目录里的会话 → 工具、沉淀规则、补记提醒全开
 * - 其它任何目录里的会话 → 九样都不出现，连工具 schema 都不注册
 *
 * 子目录也算，是因为用户经常在 `D:\考研学习\408-计算机学科专业基础` 里开新会话。
 */

import { isInsideWorkspace } from './workspace.js'

/** 控制层文件的 schema 标记，升级格式时用它判断要不要迁移。 */
export const BINDING_SCHEMA = 'kaoyan.binding.v1'

export interface WorkspaceBinding {
  /** 工作区根目录的绝对路径（数据目录是它的 `.kaoyan` 子目录） */
  path: string
  /** 绑定的时间，ISO 字符串。只用于显示顺序与排查，不参与判定。 */
  boundAt: string
  /** 显示名。留空时用目录名。 */
  title?: string
}

export interface BindingFile {
  schema: typeof BINDING_SCHEMA
  /** 按绑定先后排序；第一个是「主工作区」 */
  workspaces: WorkspaceBinding[]
}

export function emptyBindingFile(): BindingFile {
  return { schema: BINDING_SCHEMA, workspaces: [] }
}

/**
 * 宽松解析控制层文件：任何一段坏掉都不能让插件整体起不来。
 *
 * 宁可少认一个工作区（工具不出现，用户会去设置里看），
 * 也不要因为一个坏字段抛异常导致插件整个 pending。
 */
export function parseBindingFile(raw: unknown): BindingFile {
  if (raw === null || typeof raw !== 'object') return emptyBindingFile()
  const obj = raw as Record<string, unknown>
  const list = Array.isArray(obj.workspaces) ? obj.workspaces : []
  const seen = new Set<string>()
  const workspaces: WorkspaceBinding[] = []
  for (const item of list) {
    if (item === null || typeof item !== 'object') continue
    const row = item as Record<string, unknown>
    const path = typeof row.path === 'string' ? row.path.trim() : ''
    if (path === '') continue
    const key = path.toLowerCase().replace(/\//g, '\\').replace(/\\+$/, '')
    if (seen.has(key)) continue
    seen.add(key)
    workspaces.push({
      path,
      boundAt: typeof row.boundAt === 'string' && row.boundAt !== '' ? row.boundAt : new Date(0).toISOString(),
      ...(typeof row.title === 'string' && row.title !== '' ? { title: row.title } : {}),
    })
  }
  return { schema: BINDING_SCHEMA, workspaces }
}

/**
 * 找出 `cwd` 属于哪个已绑定的工作区。
 *
 * 返回最具体的那个（路径最长）：同时绑了 `D:\考研学习` 和
 * `D:\考研学习\408-计算机学科专业基础` 时，后者里的会话归后者。
 * 这决定了数据写进哪个 `.kaoyan`。
 */
export function resolveBoundWorkspace(cwd: string, bindings: readonly WorkspaceBinding[]): WorkspaceBinding | null {
  if (typeof cwd !== 'string' || cwd.trim() === '') return null
  let best: WorkspaceBinding | null = null
  for (const b of bindings) {
    if (!isInsideWorkspace(cwd, [b.path])) continue
    if (best === null || b.path.length > best.path.length) best = b
  }
  return best
}

/** `cwd` 是否落在任一绑定工作区里。判定「插件要不要对这个会话生效」只看这个。 */
export function isBound(cwd: string, bindings: readonly WorkspaceBinding[]): boolean {
  return resolveBoundWorkspace(cwd, bindings) !== null
}

/** 给面板显示用的名字：优先 title，其次目录名。 */
export function bindingLabel(binding: WorkspaceBinding): string {
  if (typeof binding.title === 'string' && binding.title !== '') return binding.title
  const parts = binding.path.replace(/\//g, '\\').replace(/\\+$/, '').split('\\')
  return parts[parts.length - 1] || binding.path
}
