import type { KaoyanConfig, Mistake } from '../core/types.js'
import type { Note } from '../core/notes.js'
import type { KaoyanBridge } from './panel.js'

/**
 * 通过同源 HTTP 调 host 侧。
 *
 * 路径写相对形式 `api/kaoyan/...`：DSH Web 外壳从根路径提供页面，
 * 绝对形式 `/api/kaoyan/...` 在当前挂载下也一样，但相对形式能扛住非根挂载。
 *
 * 注意：DSH 的精确 Fetch 路由只接受 GET / HEAD / POST。
 * 所以「改配置」「标记复习」「删除」这些写操作全部走 POST，
 * 使用 PUT / DELETE 会直接 405。
 */
const BASE = 'api/kaoyan'

interface Envelope<T> {
  ok: boolean
  value?: T
  error?: string
}

async function call<T>(method: 'GET' | 'POST', sub: string, body?: unknown): Promise<T> {
  const res = await fetch(BASE + sub, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!res.ok) {
    throw new Error(`请求 ${sub} 失败：HTTP ${res.status}`)
  }
  const env = (await res.json()) as Envelope<T>
  if (!env.ok) throw new Error(env.error ?? '未知错误')
  return env.value as T
}

export interface SessionRow {
  ts: string
  subjectId: string
  chapterId?: string
  total: number
  correct: number
  durationMin: number
  source?: string
}

/** 宿主提供的可选能力：在侧边栏打开错题文件。 */
export interface BridgeHostHooks {
  /** 通过 client ctx 拿到的宿主服务，晚绑定，避免 apply 期间服务未就绪 */
  getService?: (name: string) => any
  onOpenMistake?: (id: string) => void
}

/** 绑定表：插件只服务这里面列出的工作区（含子目录）。 */
export interface BindingRow {
  path: string
  boundAt: string
  title?: string
}

export interface BindingInfo {
  /** 控制层目录（绑定表放在这里，不放在工作区里） */
  controlDir: string
  workspaces: BindingRow[]
  primary: BindingRow | null
  /** 主工作区的数据目录；没有绑定时为 null */
  dataRoot: string | null
}

export function createHttpBridge(opts?: BridgeHostHooks): KaoyanBridge {
  const openMistake = (id: string) => {
    // 1) 外层显式给了打开方式就用它
    if (opts?.onOpenMistake) {
      try {
        opts.onOpenMistake(id)
        return
      } catch {
        /* 落到下面继续尝试 */
      }
    }
    // 2) 走侧边栏资源打开（和「文件」标签页里的行为一致）
    try {
      const sidebarRight = opts?.getService?.('sidebarRight')
      if (sidebarRight && typeof sidebarRight.openResource === 'function') {
        sidebarRight.openResource(`dsh-resource://file/.kaoyan/mistakes/${id}.md`, { kind: 'document' })
        return
      }
    } catch {
      /* 打不开文件是锦上添花，不抛 */
    }
    // 3) 最后一招：交给外壳可能提供的全局钩子
    try {
      ;(globalThis as any).__DSH_OPEN_FILE__?.(`.kaoyan/mistakes/${id}.md`)
    } catch {
      /* ignore */
    }
  }

  return {
    loadConfig: () => call<KaoyanConfig | null>('GET', '/config'),
    saveConfig: async (cfg) => {
      await call<boolean>('POST', '/config', cfg)
    },
    listMistakes: () => call<Mistake[]>('GET', '/mistakes'),
    createMistake: async (input) => {
      const r = await call<{ id: string; mistake: Mistake }>('POST', '/mistakes', input)
      return r.mistake
    },
    markReviewed: async (id, mastered) => {
      await call<Mistake>('POST', '/mistakes/review', { id, mastered })
    },
    deleteMistake: async (id) => {
      await call<boolean>('POST', '/mistakes/delete', { id })
    },
    listSessions: () => call<SessionRow[]>('GET', '/sessions'),
    bootstrap: async (cohort, preset) => call<KaoyanConfig>('POST', '/bootstrap', { cohort, preset }),
    openMistake,

    // ── 知识库 ──
    listNotes: () => call<Note[]>('GET', '/notes'),
    createNote: (input) => call<Note>('POST', '/notes', input),
    updateNote: async (id, patch) => {
      const r = await call<Note>('POST', '/notes/update', { id, ...patch })
      return r
    },
    reviewNote: async (id) => {
      await call<Note>('POST', '/notes/review', { id })
    },
    deleteNote: async (id) => {
      await call<boolean>('POST', '/notes/delete', { id })
    },

    // ── 工作区绑定 ──
    getBinding: () => call<BindingInfo>('GET', '/binding'),
    bindWorkspace: async (path, title) => {
      const r = await call<{ workspaces: BindingRow[] }>('POST', '/binding', { action: 'bind', path, title })
      return r.workspaces
    },
    unbindWorkspace: async (path) => {
      const r = await call<{ workspaces: BindingRow[] }>('POST', '/binding', { action: 'unbind', path })
      return r.workspaces
    },
  }
}
