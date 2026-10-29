/**
 * 工作区判定：纯字符串运算，无 IO、无 node 依赖。
 *
 * 存在的理由（2026-10-29 的实际问题）：
 * 这个插件原来把数据目录、AI 工具、系统提示里的「自动沉淀规则」全部挂在
 * 部署级默认目录上（workingDirectory.defaultDirectory），
 * 于是**任何工作区**的会话都能看到 kaoyan_* 工具、都会读到沉淀规则，
 * 在 MotionWeaver 那种工程对话里也会触发「该记一条考研知识点了」的提醒。
 *
 * 修法不是「让模型自己判断」，而是把范围在宿主侧钉死：
 * 只有 cwd 落在允许列表里的会话才注册工具、才注入提示、才触发提醒。
 */

/**
 * 归一化一个路径用于比较：正斜杠转反斜杠、去掉尾部分隔符、转小写。
 *
 * Windows 路径不区分大小写，而用户手写的 allowedWorkspaces 可能写成
 * `D:\考研学习` 或 `d:/考研学习/`，比较时必须归一到同一形态。
 * 返回空串表示这不是一条有效路径。
 */
export function normalizeWorkspacePath(p: string): string {
  if (typeof p !== 'string') return ''
  let s = p.trim()
  if (s === '') return ''
  s = s.replace(/\//g, '\\')
  // 去掉尾部的一个或多个分隔符。
  // 下限用 3 而不是 1：`D:\` 本身就是盘符根形式，剥到 `D:` 会让它
  // 和 `D:\考研学习` 再也匹配不上（长度 3 = 盘符 + 冒号 + 分隔符）。
  while (s.length > 3 && s.endsWith('\\')) s = s.slice(0, -1)
  return s.toLowerCase()
}

/**
 * 判断 `cwd` 是否落在 `roots` 里任意一个工作区内。
 *
 * 「落在里面」指相等或在其子目录下——在 `D:\考研学习\408-计算机学科专业基础`
 * 里开的会话当然也是考研学习，不能因为多一层目录就判否。
 * 边界用分隔符卡住，避免 `D:\考研学习2` 命中 `D:\考研学习`。
 */
export function isInsideWorkspace(cwd: string, roots: readonly string[]): boolean {
  const target = normalizeWorkspacePath(cwd)
  if (target === '') return false
  for (const root of roots) {
    const normalized = normalizeWorkspacePath(root)
    if (normalized === '') continue
    if (target === normalized) return true
    // 盘符根（`d:\`）已经以分隔符结尾，不能再补一个，否则永远匹配不上
    const prefix = normalized.endsWith('\\') ? normalized : normalized + '\\'
    if (target.startsWith(prefix)) return true
  }
  return false
}

/**
 * 解析一个工作区列表（来自配置项或环境变量）。
 * 分隔符接受 `;` 和 `,`，两侧空白与成对引号会被去掉，空项丢弃。
 */
export function parseWorkspaceList(raw: string | undefined | null): string[] {
  if (typeof raw !== 'string' || raw.trim() === '') return []
  return raw
    .split(/[;,]/)
    .map((s: string) => s.trim().replace(/^["']|["']$/g, '').trim())
    .filter((s: string) => s !== '')
}

/** 本插件在工作区里的数据目录名。 */
export const DATA_DIR_NAME = '.kaoyan'
