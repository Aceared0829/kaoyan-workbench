import type { KaoyanConfig } from './core/types.js'
import { randomUUID } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync } from 'node:fs'
import { KaoyanStore, DATA_VERSION } from './core/store.js'
import { createDefaultConfig } from './core/defaults.js'
import { createNodeFsAdapter } from './host-fs.js'
import { validateConfig, validateMistake } from './core/validate.js'
import { computePhase, todayString } from './core/phase.js'
import { isDue } from './core/review.js'
import { computeToday, masteryBySubject, weakestChapters } from './core/stats.js'
import { DATA_DIR_NAME } from './core/workspace.js'
import { classifyTurn } from './core/classify.js'
import {
  type BindingFile,
  type WorkspaceBinding,
  emptyBindingFile,
  parseBindingFile,
  resolveBoundWorkspace,
} from './core/binding.js'

/**
 * Host 侧插件。
 *
 * 四件事：
 * 1. 维护**工作区绑定**（控制层，存在 DSH profile 目录）
 * 2. 按绑定给每个工作区提供 KaoyanStore（数据层，存在工作区里的 .kaoyan）
 * 3. 注册 HTTP 路由 /api/kaoyan/*，供 client 侧同源 fetch
 * 4. 把关键能力注册成 AI 工具——**只在被绑定的工作区里**
 *
 * 注意（这是之前「插件一直异常 / apply 从不执行」的根因）：
 * - `inject` 必须是「服务名数组」或「服务名 → 拦截配置」。写成 { optional: [...] }
 *   等于声明依赖一个名叫 optional 的服务，它永远不存在，fiber 会一直停在
 *   pending，apply 一次都不会被调用。
 * - `Config` 必须是 Schemastery schema（带 ~standard）。写成普通 JSON Schema
 *   对象会让宿主把它判成 unsupported，配置校验时直接抛错。这里不导出
 *   Config，宿主按「无配置」处理，配置项走 apply 的第二参数自行兜底。
 */

export const name = 'kaoyan-workbench'

/**
 * 需要的宿主服务。都由 DSH base 提供，缺失才会停在 pending。
 *
 * **只列真正必需的**。`systemPrompt` 不在这里——它只是「自动沉淀」用的，
 * 缺了也应该退化成「只手动记」，而不是让整个插件卡在 PENDING。
 * 之前把可选服务写进 inject，正是插件一直「显示异常」的根因之一。
 */
export const inject = ['connection', 'tools']

/**
 * 本插件写入会话时用的来源 kind。
 *
 * 必须是「生产者自有」的值：session format v4 在写入准入与读回时都会拒绝
 * 裸的 `kind: 'plugin'`（`SessionFormatError: format v4 message requires a
 * producer-owned source kind`），并且要求消息带 id / role / content 三者齐全。
 * 写法与宿主内置插件一致：`plugin:<包名>`。
 */
export const SOURCE_KIND = 'plugin:kaoyan-workbench'

export interface PluginOptions {
  /**
   * 控制层目录（存绑定表）。默认取 DSH_PROFILE_DIR/.kaoyan-control。
   * 只给测试用，正常运行不用配。
   */
  controlDir?: string
  /** 是否注册 AI 工具 */
  registerTools?: boolean
  /** 是否把「自动沉淀」规则注入系统提示（默认开） */
  autoCapture?: boolean
}

const ROUTE_PREFIX = '/api/kaoyan'

function joinPath(...parts: string[]): string {
  return parts
    .filter((p) => p !== '')
    .map((p, i) => (i === 0 ? p.replace(/[\\/]+$/, '') : p.replace(/^[\\/]+|[\\/]+$/g, '')))
    .join('/')
}

/** 统一响应：永远给 client 一个结构化结果，不抛 */
function ok(value: unknown) {
  return { ok: true, value }
}
function fail(message: string) {
  return { ok: false, error: message }
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

/** 控制层目录：优先 DSH_PROFILE_DIR，其次 DSH_HOME/profiles/desktop，最后进程目录。 */
function resolveControlDir(options: PluginOptions): string {
  if (typeof options.controlDir === 'string' && options.controlDir !== '') return options.controlDir
  const candidates: string[] = []
  try {
    const dir = process.env.DSH_PROFILE_DIR
    if (typeof dir === 'string' && dir !== '') candidates.push(dir)
  } catch {
    /* ignore */
  }
  try {
    const home = process.env.DSH_HOME
    if (typeof home === 'string' && home !== '') candidates.push(joinPath(home, 'profiles', 'desktop'))
  } catch {
    /* ignore */
  }
  if (candidates.length === 0) candidates.push(process.cwd())
  return joinPath(candidates[0]!, '.kaoyan-control')
}

interface BindingState {
  file: BindingFile
  loaded: boolean
}

function loadBindings(controlDir: string, state: BindingState): BindingFile {
  if (state.loaded) return state.file
  state.loaded = true
  try {
    const raw = readFileSync(joinPath(controlDir, 'bindings.json'), 'utf8')
    state.file = parseBindingFile(JSON.parse(raw))
  } catch {
    // 文件不存在 / 坏掉 → 空绑定。插件照常挂载，只是哪个工作区都不生效，
    // 用户去面板设置里绑一次即可。
    state.file = emptyBindingFile()
  }
  return state.file
}

function saveBindings(controlDir: string, state: BindingState, next: BindingFile): void {
  mkdirSync(controlDir, { recursive: true })
  writeFileSync(joinPath(controlDir, 'bindings.json'), JSON.stringify(next, null, 2) + '\n', 'utf8')
  state.file = next
  state.loaded = true
}

function readHeaderCwd(agent: any): string | undefined {
  try {
    const cwd = agent?.session?.header?.cwd
    return typeof cwd === 'string' && cwd !== '' ? cwd : undefined
  } catch {
    return undefined
  }
}

function readServiceDir(ctx: any, agent: any): string | undefined {
  try {
    const session = agent?.session
    const wd = ctx?.reflect?.get?.('workingDirectory')
    if (!session || !wd || typeof wd.get !== 'function') return undefined
    const dir = wd.get(session)
    return typeof dir === 'string' && dir !== '' ? dir : undefined
  } catch {
    return undefined
  }
}

/**
 * 一个会话「能不能用考研工作台」，以及它的数据目录在哪。
 *
 * 判据只有绑定：cwd 落在某个已绑定工作区（含子目录）里 → 生效；
 * 数据目录 = 那个工作区根下的 `.kaoyan`。
 *
 * 绑定多个时取最具体的那个（路径最长的）。
 */
function resolveSessionScope(
  ctx: any,
  agent: any,
  bindings: readonly WorkspaceBinding[],
): { workspace: WorkspaceBinding; dataRoot: string } | null {
  if (bindings.length === 0) return null
  const cwd = readHeaderCwd(agent) ?? readServiceDir(ctx, agent)
  if (cwd === undefined) return null
  const hit = resolveBoundWorkspace(cwd, bindings)
  if (hit === null) return null
  return { workspace: hit, dataRoot: joinPath(hit.path, DATA_DIR_NAME) }
}

export function apply(ctx: any, options: PluginOptions = {}): void {
  const opts = options ?? {}
  try {
    applyInner(ctx, opts)
  } catch (e) {
    // 兜住一切：插件挂了也不能让 DSH 把整个插件判为异常
    try {
      ctx?.logger?.error?.('[kaoyan] 初始化失败：' + (e instanceof Error ? (e.stack ?? e.message) : String(e)))
    } catch {
      /* logger 也没有就算了 */
    }
  }
}

function applyInner(ctx: any, options: PluginOptions): void {
  const controlDir = resolveControlDir(options)
  const bindingState: BindingState = { file: emptyBindingFile(), loaded: false }
  const bindings = () => loadBindings(controlDir, bindingState).workspaces

  /** 每个工作区一个 store。store 只记路径与 fs 适配器，缓存纯粹是省得反复构造。 */
  const stores = new Map<string, KaoyanStore>()
  const storeFor = (dataRoot: string): KaoyanStore => {
    const key = dataRoot.toLowerCase()
    const hit = stores.get(key)
    if (hit !== undefined) return hit
    const fresh = new KaoyanStore({ dataRoot, fs: createNodeFsAdapter() })
    stores.set(key, fresh)
    return fresh
  }

  /** 主工作区：绑定列表的第一个。面板与 HTTP 路由用它（面板是全局的，会话才是局部的）。 */
  const primaryBinding = (): WorkspaceBinding | null => bindings()[0] ?? null
  const primaryDataRoot = (): string => {
    const b = primaryBinding()
    return b === null ? joinPath(controlDir, 'unbound') : joinPath(b.path, DATA_DIR_NAME)
  }

  /** 会话级判定：这个 agent 能不能用考研工作台。工具、提示、提醒三处共用。 */
  const scopeOf = (agent: any) => resolveSessionScope(ctx, agent, bindings())
  const allows = (agent: any) => scopeOf(agent) !== null

  /** 工具用：优先会话自己的工作区，取不到才退主工作区。 */
  const storeForAgent = (agent: any): KaoyanStore => {
    const scope = scopeOf(agent)
    if (scope !== null) return storeFor(scope.dataRoot)
    return storeFor(primaryDataRoot())
  }

  try {
    const list = bindings()
    ctx?.logger?.info?.(
      `[kaoyan] 控制层：${joinPath(controlDir, 'bindings.json')}；` +
        (list.length === 0
          ? '尚未绑定任何工作区（在面板设置里绑定后才会生效）'
          : `已绑定 ${list.length} 个工作区：${list.map((b) => b.path).join(' | ')}`),
    )
  } catch {
    /* ignore */
  }

  const cfgOf = (s: KaoyanStore) => s.ensureConfig(() => createDefaultConfig())

  // ── 路由实现：按路径分组，组内再按方法分发 ──
  type Handler = (body: any) => Promise<any>
  const routes: Array<{ path: string; GET?: Handler; POST?: Handler }> = [
    {
      // 绑定表读写：设置页用它绑定/解绑工作区
      path: '/binding',
      GET: async () => {
        const list = bindings()
        return ok({
          controlDir,
          workspaces: list,
          primary: primaryBinding(),
          dataRoot: list.length === 0 ? null : primaryDataRoot(),
        })
      },
      POST: async (body) => {
        const action = String(body?.action ?? '')
        const rawPath = typeof body?.path === 'string' ? body.path.trim() : ''

        if (action === 'bind') {
          if (rawPath === '') return fail('路径不能为空')
          if (!existsSync(rawPath)) return fail('目录不存在：' + rawPath)
          try {
            if (!statSync(rawPath).isDirectory()) return fail('这不是一个目录：' + rawPath)
          } catch (e) {
            return fail('无法访问该目录：' + String(e))
          }
          const current = bindings()
          const trimmed = rawPath.replace(/[\\/]+$/, '')
          if (current.some((b) => b.path.toLowerCase() === trimmed.toLowerCase())) {
            return fail('这个工作区已经绑定过了')
          }
          const title = typeof body?.title === 'string' && body.title.trim() !== '' ? body.title.trim() : undefined
          const next: BindingFile = {
            schema: bindingState.file.schema,
            workspaces: [...current, { path: trimmed, boundAt: new Date().toISOString(), ...(title ? { title } : {}) }],
          }
          saveBindings(controlDir, bindingState, next)
          return ok({ workspaces: next.workspaces })
        }

        if (action === 'unbind') {
          if (rawPath === '') return fail('路径不能为空')
          const current = bindings()
          const next: BindingFile = {
            schema: bindingState.file.schema,
            workspaces: current.filter((b) => b.path.toLowerCase() !== rawPath.toLowerCase()),
          }
          if (next.workspaces.length === current.length) return fail('没有找到这个绑定：' + rawPath)
          saveBindings(controlDir, bindingState, next)
          return ok({ workspaces: next.workspaces })
        }

        return fail('未知操作：' + action)
      },
    },
    {
      path: '/config',
      GET: async () => ok(await storeFor(primaryDataRoot()).readConfig()),
      POST: async (body) => {
        const v = validateConfig(body)
        if (!v.ok) return fail(v.errors.join('；'))
        await storeFor(primaryDataRoot()).writeConfig(body as KaoyanConfig)
        return ok(true)
      },
    },
    {
      path: '/bootstrap',
      POST: async (body) => {
        const cohort = Number(body?.cohort ?? 28)
        if (!Number.isInteger(cohort) || cohort < 20 || cohort > 99) {
          return fail('届数应为两位数，如 28')
        }
        const preset = String(body?.preset ?? '22408')
        const cfg = await storeFor(primaryDataRoot()).ensureConfig(() => {
          const c = createDefaultConfig(cohort, String(body?.name ?? ''))
          if (preset === 'only-two') {
            c.subjects = c.subjects.filter((s) => s.id === 'math2' || s.id === 'c408')
          }
          return c
        })
        return ok(cfg)
      },
    },
    {
      path: '/mistakes',
      GET: async () => ok(await storeFor(primaryDataRoot()).listMistakes()),
      POST: async (body) => {
        const v = validateMistake(body)
        if (!v.ok) return fail(v.errors.join('；'))
        const s = storeFor(primaryDataRoot())
        const cfg = await cfgOf(s)
        const m = await s.createMistake(
          {
            subjectId: String(body.subjectId),
            groupId: body.groupId ? String(body.groupId) : undefined,
            chapterId: body.chapterId ? String(body.chapterId) : undefined,
            source: String(body.source ?? ''),
            tags: Array.isArray(body.tags) ? body.tags.map(String) : [],
            question: String(body.question ?? ''),
            wrongReason: String(body.wrongReason ?? ''),
            correctApproach: String(body.correctApproach ?? ''),
            blocker: String(body.blocker ?? ''),
          },
          cfg,
        )
        const subj = cfg.subjects.find((x) => x.id === m.subjectId)
        return ok({
          id: m.id,
          mistake: m,
          summary: `已记录：${subj?.name ?? m.subjectId} · ${m.source || '（无题源）'}`,
        })
      },
    },
    {
      path: '/mistakes/review',
      POST: async (body) => {
        const id = String(body?.id ?? '')
        if (!id) return fail('缺少 id')
        const s = storeFor(primaryDataRoot())
        const cfg = await cfgOf(s)
        const m = await s.markReviewed(id, cfg, Boolean(body?.mastered))
        return m ? ok(m) : fail('没有找到这道错题：' + id)
      },
    },
    {
      path: '/mistakes/delete',
      POST: async (body) => {
        const id = String(body?.id ?? '')
        if (!id) return fail('缺少 id')
        return ok(await storeFor(primaryDataRoot()).deleteMistake(id))
      },
    },
    {
      path: '/sessions',
      GET: async () => ok(await storeFor(primaryDataRoot()).listSessions()),
      POST: async (body) => {
        const ts = String(body?.ts ?? new Date().toISOString())
        await storeFor(primaryDataRoot()).appendSession({
          ts,
          subjectId: String(body?.subjectId ?? ''),
          chapterId: body?.chapterId ? String(body.chapterId) : undefined,
          total: Number(body?.total ?? 0),
          correct: Number(body?.correct ?? 0),
          durationMin: Number(body?.durationMin ?? 0),
          source: body?.source ? String(body.source) : undefined,
        })
        return ok(true)
      },
    },
    {
      path: '/today',
      GET: async () => {
        const s = storeFor(primaryDataRoot())
        const cfg = await cfgOf(s)
        const [mistakes, sessions] = await Promise.all([s.listMistakes(), s.listSessions()])
        return ok({
          phase: computePhase(cfg.profile.examDate),
          progress: computeToday(sessions, mistakes, cfg),
          due: mistakes.filter((m) => isDue(m, todayString())).length,
        })
      },
    },
    {
      path: '/stats',
      GET: async () => {
        const s = storeFor(primaryDataRoot())
        const cfg = await cfgOf(s)
        const mistakes = await s.listMistakes()
        return ok({
          total: mistakes.length,
          mastery: masteryBySubject(mistakes),
          chapters: cfg.subjects.flatMap((sub) => sub.groups.flatMap((g) => g.chapters.map((c) => c.id))).length,
          weakest: weakestChapters(mistakes, 6),
        })
      },
    },
    {
      path: '/notes',
      GET: async () => ok(await storeFor(primaryDataRoot()).listNotes()),
      POST: async (body) => {
        const title = String(body?.title ?? '').trim()
        if (title === '') return fail('标题必填——一句话说清这个知识点是什么')
        const subjectId = String(body?.subjectId ?? '')
        if (subjectId === '') return fail('必须选科目')
        const note = await storeFor(primaryDataRoot()).createNote({
          subjectId,
          chapterId: body?.chapterId ? String(body.chapterId) : undefined,
          title,
          body: String(body?.body ?? ''),
          pitfalls: String(body?.pitfalls ?? ''),
          tags: Array.isArray(body?.tags) ? body.tags.map(String) : [],
          status: body?.status ? (String(body.status) as any) : undefined,
          mistakeIds: Array.isArray(body?.mistakeIds) ? body.mistakeIds.map(String) : [],
        })
        return ok(note)
      },
    },
    {
      path: '/notes/update',
      POST: async (body) => {
        const id = String(body?.id ?? '')
        if (id === '') return fail('缺少 id')
        const patch: any = {}
        for (const k of ['title', 'body', 'pitfalls', 'status', 'chapterId']) {
          if (body?.[k] !== undefined) patch[k] = String(body[k])
        }
        if (Array.isArray(body?.tags)) patch.tags = body.tags.map(String)
        if (Array.isArray(body?.mistakeIds)) patch.mistakeIds = body.mistakeIds.map(String)
        const note = await storeFor(primaryDataRoot()).updateNote(id, patch)
        return note ? ok(note) : fail('没有这个知识点：' + id)
      },
    },
    {
      path: '/notes/review',
      POST: async (body) => {
        const id = String(body?.id ?? '')
        if (id === '') return fail('缺少 id')
        const note = await storeFor(primaryDataRoot()).reviewNote(id)
        return note ? ok(note) : fail('没有这个知识点：' + id)
      },
    },
    {
      path: '/notes/delete',
      POST: async (body) => {
        const id = String(body?.id ?? '')
        if (id === '') return fail('缺少 id')
        return ok(await storeFor(primaryDataRoot()).deleteNote(id))
      },
    },
    {
      path: '/meta',
      GET: async () =>
        ok({
          dataRoot: primaryBinding() === null ? null : primaryDataRoot(),
          controlDir,
          dataVersion: DATA_VERSION,
          version: 5,
          bound: bindings().length > 0,
        }),
    },
    {
      path: '/account',
      /**
       * DeepSeek 账号资料。**必须在 Host 侧读**：
       * ctx.remote.account.getProfile 要求 clientMetadata.version，
       * 而那个版本号来自 DSH 源码构建时内联的 process.env.DSH_CLIENT_VERSION——
       * 第三方插件的 esbuild bundle 里没有这个内联，浏览器侧永远是 undefined。
       * Host 进程里有真实值（cordis.patch.yml 里就是用 process.env 读的），
       * 所以这里取到后直接透传。
       */
      GET: async () => {
        try {
          const account = ctx.reflect?.get?.('deepseekAccount')
          if (!account || typeof account.getProfile !== 'function') {
            return ok({ kind: 'unavailable', reason: 'account service not mounted' })
          }
          const version =
            typeof process !== 'undefined' && process.env ? process.env.DSH_CLIENT_VERSION : undefined
          if (typeof version !== 'string' || version === '') {
            return ok({ kind: 'unavailable', reason: 'no DSH_CLIENT_VERSION in host' })
          }
          const offset = -new Date().getTimezoneOffset() * 60
          const result = await account.getProfile({ version, locale: 'zh', timezoneOffsetSeconds: offset })
          if (result === null) return ok({ kind: 'signed-out' })
          if (result.status !== 'ready' || !result.value) return ok({ kind: 'failed' })
          const p = result.value
          return ok({
            kind: 'ready',
            profile: {
              id: p.id ?? null,
              name: p.name ?? null,
              contact: p.contact ?? null,
              avatarUrl: p.avatarUrl ?? null,
            },
          })
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e)
          ctx.logger?.warn?.('[kaoyan] 读账号资料失败：' + msg)
          return ok({ kind: 'failed', reason: msg })
        }
      },
    },
  ]

  // ── 注册 HTTP 路由 ──
  // 正确接口是 ctx.connection.fetch.register({ path, methods, requestBody, fetch })。
  // connection 没有 route() 方法；精确 Fetch 路由只认 GET / HEAD / POST，
  // 所以所有写操作都走 POST（不再用 PUT / DELETE）。
  try {
    ctx.effect(() => {
      const disposers: Array<() => Promise<void>> = []
      for (const route of routes) {
        const methods: Array<'GET' | 'POST'> = []
        if (route.GET) methods.push('GET')
        if (route.POST) methods.push('POST')
        const fullPath = ROUTE_PREFIX + route.path
        try {
          const dispose = ctx.connection.fetch.register({
            path: fullPath,
            methods,
            requestBody: 'buffered',
            fetch: async (request: Request) => {
              const method = request.method.toUpperCase()
              const handler = method === 'GET' ? route.GET : method === 'POST' ? route.POST : undefined
              if (!handler) return json(405, fail(`方法不允许：${method} ${fullPath}`))
              let body: any = null
              if (method === 'POST') {
                try {
                  body = await request.json()
                } catch {
                  body = null
                }
              }
              try {
                return json(200, await handler(body))
              } catch (e) {
                const msg = e instanceof Error ? e.message : String(e)
                try {
                  ctx.logger?.warn?.(`[kaoyan] ${method} ${fullPath} 失败：${msg}`)
                } catch {
                  /* ignore */
                }
                return json(500, fail(msg))
              }
            },
          })
          disposers.push(dispose)
        } catch (e) {
          ctx.logger?.warn?.(`[kaoyan] 注册 ${fullPath} 失败：${String(e)}`)
        }
      }
      ctx.logger?.info?.(`[kaoyan] 已注册 ${disposers.length} 条 HTTP 路由`)
      return async () => {
        for (const dispose of disposers) {
          try {
            await dispose()
          } catch {
            /* ignore */
          }
        }
      }
    }, 'kaoyan: http routes')
  } catch (e) {
    ctx?.logger?.warn?.('[kaoyan] HTTP 路由注册失败：' + String(e))
  }

  // ── 注册 AI 工具 ──
  if (options.registerTools !== false) {
    registerTools(ctx, storeForAgent, cfgOf, allows)
  }

  // ── 注入「自动沉淀」规则到系统提示 ──
  //
  // 这是「智能沉淀」的实现方式：**不额外调 LLM**，而是把判断规则写进
  // 每轮都会读到的系统提示里，让模型自己在对话中判断「这段有学习价值 → 记下来」。
  //
  // 为什么不挂在 agent/turn-stopping 里再调一次模型：
  // 那会让每一轮对话（包括「今天几号」这种）都多一次 LLM 调用，
  // 延迟和 token 都翻倍，而且闲聊也会被污染进知识库。
  if (options.autoCapture !== false) {
    installCaptureGuidance(ctx, controlDir, allows)
    installCaptureReminder(ctx, storeForAgent, allows)
  }
}

/**
 * 一轮结束后，若「这轮聊了学习内容但一条都没记」，就在下一轮注入一句提醒。
 *
 * **不调 LLM、不阻塞对话**：
 * - 挂在 `agent/turn-stopping` 上，但只做纯本地判断（读事件类型 + 条目数变化）
 * - 判断结果作为 next-turn 的上下文注入，由模型自己决定要不要补记
 *
 * 之所以要这一层：只靠系统提示里写规则，模型偶尔会「聊完就忘」。
 * 这一层是兜底，代价接近零。
 *
 * **只在已绑定的工作区里生效**（`allows`）。
 * 这是 2026-10-29 那次误打扰的直接来源：工程对话里出现了「题」「定义」
 * 这类词，被当成学习轮次，于是下一轮就收到了「有考研内容但没记」的提示。
 */
function installCaptureReminder(
  ctx: any,
  storeForAgent: (agent: any) => KaoyanStore,
  allows: (agent: any) => boolean,
): void {
  try {
    const pendingBySession = new Map<string, { studyTurns: number; notedAtStart: number }>()

    const countNote = async (agent: any): Promise<number> => {
      try {
        const store = storeForAgent(agent)
        const [notes, mistakes] = await Promise.all([store.listNotes(), store.listMistakes()])
        // 用一个稳定的量：条目总数。mtime 在虚拟文件系统里未必可靠。
        return notes.length + mistakes.length
      } catch {
        return -1
      }
    }

    ctx.on('agent/turn-stopping', async ({ agent }: any) => {
      try {
        // 不在绑定工作区里的会话，连统计都不做
        if (!allows(agent)) return
        const sessionId = String(agent?.session?.id ?? '')
        if (sessionId === '') return
        const state = pendingBySession.get(sessionId)
        if (state === undefined) return

        const total = await countNote(agent)
        if (total < 0) return

        // 这一轮聊了学习内容，但条目数没变 → 提示下一轮补记
        if (state.studyTurns >= 2 && total === state.notedAtStart) {
          try {
            agent.inject?.({
              id: randomUUID(),
              role: 'user',
              content: [
                {
                  type: 'text',
                  text:
                    '[kaoyan] 刚才这段对话有考研学习内容，但知识库和错题本里没有新增任何条目。' +
                    '如果确实有值得记的概念、错因或做题结果，现在补记（先查重）；如果只是闲聊，忽略这条。',
                },
              ],
              source: { kind: SOURCE_KIND, form: 'notice' },
            })
          } catch {
            /* 注入失败不影响对话 */
          }
        }
        pendingBySession.delete(sessionId)
      } catch {
        /* 统计失败就跳过这一轮 */
      }
    })

    // 每轮开始时种下基线
    ctx.on('agent/pre-step', async (payload: any, next: () => Promise<any>) => {
      const decision = await next()
      try {
        if (decision?.kind === 'enter') {
          const agent = payload?.agent
          if (!allows(agent)) return decision
          const sessionId = String(agent?.session?.id ?? '')
          if (sessionId !== '' && !pendingBySession.has(sessionId)) {
            void countNote(agent).then((n) => {
              if (n >= 0) pendingBySession.set(sessionId, { studyTurns: 0, notedAtStart: n })
            })
          }
          const state = pendingBySession.get(sessionId)
          if (state !== undefined) {
            // 两段判定：开发信号优先否决，再看有没有学习行为。
            // 只看关键词会把「讨论插件实现」算成学习——那些词本身就是考研词。
            const verdict = classifyTurn(String(JSON.stringify(decision.messages ?? '')).slice(0, 20000))
            if (verdict === 'study') state.studyTurns += 1
            // neutral 不动计数；develop 把计数清零，避免开发对话攒够两轮后误报
            else if (verdict === 'develop') state.studyTurns = 0
          }
        }
      } catch {
        /* ignore */
      }
      return decision
    })
  } catch (e) {
    ctx?.logger?.warn?.('[kaoyan] 沉淀提醒安装失败：' + String(e))
  }
}

/**
 * 粗略判断「像在学习」的关键词。
 *
 * **已废弃**：只靠关键词会把「讨论插件实现」当成学习内容
 * （`.kaoyan`、`kaoyan_note_add`、知识库这些东西本身就是考研词）。
 * 现在用 `classifyTurn()` 做两段判定：先否决开发信号，再看学习行为。
 * 这个数组只为兼容旧引用保留，不要在新代码里用。
 */
const STUDY_HINTS = [
  '考研', '真题', '背单词', '专业课', '数二', '英二',
  '高数', '线代', '概率论', '数据结构', '操作系统', '计算机网络', '组成原理',
  '408', '政治大题', '英语阅读', '完形填空', '翻译题', '大作文', '小作文',
  '做错题', '错题本', '知识点记', '复习计划',
]

/**
 * 把沉淀规则注入系统提示。
 *
 * 规则要窄：只写「什么算学习内容」和「记之前先查重」，
 * 不要写成一大段说教——系统提示每轮都占 token。
 *
 * **只在绑定的工作区里注入**：用 `text` 的函数形态按会话判断，
 * 不在范围内的会话拿到空串，等于这条规则不存在。
 * 之前是无条件注入，于是 MotionWeaver 那种工程会话每一轮都要读一遍
 * 考研沉淀规则，既占 token 又容易让模型硬凑条目。
 */
function installCaptureGuidance(
  ctx: any,
  controlDir: string,
  allows: (agent: any) => boolean,
): void {
  try {
    // 软取：systemPrompt 不在 inject 里，缺了只跳过沉淀规则，不影响插件其余功能
    const systemPrompt = ctx?.systemPrompt ?? ctx?.reflect?.get?.('systemPrompt')
    if (!systemPrompt || typeof systemPrompt.section !== 'function') {
      ctx?.logger?.info?.('[kaoyan] 没有 systemPrompt 服务，跳过自动沉淀规则（手动记仍可用）')
      return
    }

    const text = `## 考研学习台：自动沉淀规则

用户已把考研工作台绑定到某个工作区（控制层：${controlDir}）；你只在这个工作区里的会话工作。

**必须沉淀**（用户没明说也要记）：

- 讨论了某个考研概念的定义、推导、易错点 → \`kaoyan_note_add\`
- 用户做错了考研题、或说「我这个地方老搞混」→ \`kaoyan_mistake_add\`（**错因必填**，没说是「当时怎么想错的」就先问一句）
- 用户报了一次考研做题结果（数量/正确数/用时）→ \`kaoyan_session_log\`
- 用户说「把刚才那些都记下来」「沉淀一下」→ 把本轮的要点批量写入知识库

**不要沉淀**：

- 闲聊、问工具怎么用、问 DSH 本身、纯情绪表达
- 用户明确说「别记」
- **任何不属于数学二 / 408 / 英语二 / 政治的内容**。工程、代码、论文、运维一律不算，
  哪怕里面用到了某个数学工具——那是工程上下文，不是考研学习。
  不要为了「这条规则说该记」而硬凑条目，硬凑的条目会污染检索。

**记之前先查重**：写知识点前先 \`kaoyan_note_query\`（title 或 keyword）。
已经有同一条就 \`kaoyan_note_review\` 更新，不要建重复条目。

**写完只说一句结果**（工具返回的 summary），不要复述全部字段，也不要表演式地播报。`

    ctx.effect(
      () =>
        systemPrompt.section({
          name: 'kaoyan-workbench/capture',
          order: 850,
          // 函数形态：按会话 cwd 决定这条规则是否存在
          text: (context: any) => (allows(context?.agent) ? text : ''),
          interpolate: false,
        }),
      'kaoyan: capture guidance',
    )
  } catch (e) {
    ctx?.logger?.warn?.('[kaoyan] 沉淀规则注入失败：' + String(e))
  }
}

/** 工具统一输出：把 canonical 值渲染成一段文本给模型看。 */
function renderJson(_args: unknown, value: any) {
  return [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }]
}

function registerTools(
  ctx: any,
  storeForAgent: (agent: any) => KaoyanStore,
  cfgOf: (s: KaoyanStore) => Promise<KaoyanConfig>,
  allows: (agent: any) => boolean,
): void {
  // 正确的工具定义形状（宿主会校验）：{ name, description, parameters, output: { schema, render }, execute }
  // 之前用的 handler + 原始 JSON Schema parameters 会被直接拒绝，6 个工具一个都注册不上。
  const output = { schema: { type: 'object' as const, additionalProperties: true }, render: renderJson }

  const defs = [
    {
      name: 'kaoyan_mistake_add',
      description: '记录一道考研错题。必须知道科目和错因；错因是用户当时怎么想错的，不是正确答案。',
      parameters: {
        type: 'object',
        properties: {
          subjectId: { type: 'string', description: '科目 id：math2 / c408 / eng2 / pol' },
          chapterId: { type: 'string', description: '章节 id，如 ds05（树与二叉树）' },
          source: { type: 'string', description: '题目来源，如「660题 P23 第15题」' },
          wrongReason: { type: 'string', description: '错因（必填）' },
          question: { type: 'string', description: '题干，可留空' },
          correctApproach: { type: 'string', description: '正确思路，可留空' },
          tags: { type: 'array', items: { type: 'string' }, description: '标签' },
        },
        required: ['subjectId', 'wrongReason'],
      },
      execute: async (args: any, exec: any) => {
        const store = storeForAgent(exec?.agent)
        const cfg = await cfgOf(store)
        const m = await store.createMistake(
          {
            subjectId: String(args.subjectId),
            chapterId: args.chapterId ? String(args.chapterId) : undefined,
            source: String(args.source ?? ''),
            tags: Array.isArray(args.tags) ? args.tags.map(String) : [],
            question: String(args.question ?? ''),
            wrongReason: String(args.wrongReason ?? ''),
            correctApproach: String(args.correctApproach ?? ''),
            blocker: '',
          },
          cfg,
        )
        const s = cfg.subjects.find((x) => x.id === m.subjectId)
        return { ok: true, id: m.id, summary: `已记录：${s?.name ?? m.subjectId} · ${m.source || '无题源'}` }
      },
    },
    {
      name: 'kaoyan_mistake_query',
      description: '查询错题。可按科目、章节、是否已掌握过滤。',
      parameters: {
        type: 'object',
        properties: {
          subjectId: { type: 'string' },
          chapterId: { type: 'string' },
          mastered: { type: 'boolean', description: 'true 只看已掌握，false 只看未掌握' },
          limit: { type: 'number' },
        },
      },
      execute: async (args: any, exec: any) => {
        let list = await storeForAgent(exec?.agent).listMistakes()
        if (args.subjectId) list = list.filter((m) => m.subjectId === args.subjectId)
        if (args.chapterId) list = list.filter((m) => m.chapterId === args.chapterId)
        if (typeof args.mastered === 'boolean') list = list.filter((m) => m.mastered === args.mastered)
        const limit = Number(args.limit ?? 20)
        return {
          total: list.length,
          items: list.slice(0, limit).map((m) => ({
            id: m.id,
            source: m.source,
            wrongReason: m.wrongReason,
            chapterId: m.chapterId,
            mastered: m.mastered,
          })),
        }
      },
    },
    {
      name: 'kaoyan_mistake_review',
      description: '把错题标记为「复习过一次」或「已掌握」。',
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          mastered: { type: 'boolean', description: 'true 表示已掌握，之后不再安排复习' },
        },
        required: ['id'],
      },
      execute: async (args: any, exec: any) => {
        const store = storeForAgent(exec?.agent)
        const cfg = await cfgOf(store)
        const m = await store.markReviewed(String(args.id), cfg, Boolean(args.mastered))
        return m ? { ok: true, nextReview: m.nextReview, mastered: m.mastered } : { ok: false, error: '找不到该错题' }
      },
    },
    {
      name: 'kaoyan_session_log',
      description: '记录一次做题：数量、正确数、用时。',
      parameters: {
        type: 'object',
        properties: {
          subjectId: { type: 'string' },
          chapterId: { type: 'string' },
          total: { type: 'number' },
          correct: { type: 'number' },
          durationMin: { type: 'number' },
          source: { type: 'string' },
        },
        required: ['subjectId', 'total', 'correct', 'durationMin'],
      },
      execute: async (args: any, exec: any) => {
        await storeForAgent(exec?.agent).appendSession({
          ts: new Date().toISOString(),
          subjectId: String(args.subjectId),
          chapterId: args.chapterId ? String(args.chapterId) : undefined,
          total: Number(args.total),
          correct: Number(args.correct),
          durationMin: Number(args.durationMin),
          source: args.source ? String(args.source) : undefined,
        })
        return {
          ok: true,
          accuracy: Math.round((Number(args.correct) / Math.max(1, Number(args.total))) * 100) + '%',
        }
      },
    },
    {
      name: 'kaoyan_note_add',
      description: '往知识库加一个知识点（定义/要点/易错点）。和错题不同：错题记一次失误，知识点记这个知识本身。',
      parameters: {
        type: 'object',
        properties: {
          subjectId: { type: 'string', description: '科目 id：math2 / c408 / eng2 / pol' },
          chapterId: { type: 'string', description: '章节 id，如 ds05' },
          title: { type: 'string', description: '知识点标题，一句话说清是什么（必填）' },
          body: { type: 'string', description: '正文：定义、要点、推导过程' },
          pitfalls: { type: 'string', description: '易错点，最值得反复看的部分' },
          tags: { type: 'array', items: { type: 'string' }, description: '标签' },
          mistakeIds: { type: 'array', items: { type: 'string' }, description: '关联的错题 id' },
        },
        required: ['subjectId', 'title'],
      },
      execute: async (args: any, exec: any) => {
        const note = await storeForAgent(exec?.agent).createNote({
          subjectId: String(args.subjectId),
          chapterId: args.chapterId ? String(args.chapterId) : undefined,
          title: String(args.title ?? '').trim(),
          body: String(args.body ?? ''),
          pitfalls: String(args.pitfalls ?? ''),
          tags: Array.isArray(args.tags) ? args.tags.map(String) : [],
          mistakeIds: Array.isArray(args.mistakeIds) ? args.mistakeIds.map(String) : [],
        })
        return { ok: true, id: note.id, title: note.title, summary: `已入库：${note.title}` }
      },
    },
    {
      name: 'kaoyan_note_query',
      description: '查知识库。可按科目、章节、关键词、掌握程度过滤。回答知识点相关问题时先查这里。',
      parameters: {
        type: 'object',
        properties: {
          subjectId: { type: 'string' },
          chapterId: { type: 'string' },
          keyword: { type: 'string', description: '在标题、正文、易错点里搜' },
          status: { type: 'string', description: 'new / learning / familiar / mastered' },
          limit: { type: 'number' },
        },
      },
      execute: async (args: any, exec: any) => {
        let list = await storeForAgent(exec?.agent).listNotes()
        if (args.subjectId) list = list.filter((n) => n.subjectId === args.subjectId)
        if (args.chapterId) list = list.filter((n) => n.chapterId === args.chapterId)
        if (args.status) list = list.filter((n) => n.status === args.status)
        if (args.keyword) {
          const k = String(args.keyword).toLowerCase()
          list = list.filter(
            (n) =>
              n.title.toLowerCase().includes(k) ||
              n.body.toLowerCase().includes(k) ||
              n.pitfalls.toLowerCase().includes(k) ||
              n.tags.some((t) => t.toLowerCase().includes(k)),
          )
        }
        const limit = Number(args.limit ?? 20)
        return {
          total: list.length,
          items: list.slice(0, limit).map((n) => ({
            id: n.id,
            title: n.title,
            subjectId: n.subjectId,
            chapterId: n.chapterId,
            status: n.status,
            tags: n.tags,
            pitfalls: n.pitfalls.slice(0, 200),
            mistakeIds: n.mistakeIds,
          })),
        }
      },
    },
    {
      name: 'kaoyan_note_review',
      description: '把知识点标记为复习过一次，或调整掌握程度（new/learning/familiar/mastered）。',
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          status: { type: 'string', description: 'new / learning / familiar / mastered' },
        },
        required: ['id'],
      },
      execute: async (args: any, exec: any) => {
        const store = storeForAgent(exec?.agent)
        const id = String(args.id)
        let note = await store.reviewNote(id)
        if (!note) return { ok: false, error: '没有这个知识点：' + id }
        if (args.status) note = await store.updateNote(id, { status: String(args.status) as any })
        return { ok: true, reviewCount: note?.reviewCount, status: note?.status, lastReview: note?.lastReview }
      },
    },
    {
      name: 'kaoyan_stats',
      description: '取学习统计：错题总数、知识库条目数、各科掌握度、最薄弱章节。数字必须来自这里，不要自己算。',
      parameters: { type: 'object', properties: {} },
      execute: async (_args: any, exec: any) => {
        const store = storeForAgent(exec?.agent)
        const cfg = await cfgOf(store)
        const [mistakes, sessions, notes] = await Promise.all([
          store.listMistakes(),
          store.listSessions(),
          store.listNotes(),
        ])
        return {
          totalMistakes: mistakes.length,
          totalNotes: notes.length,
          notesByStatus: notes.reduce<Record<string, number>>((acc, n) => {
            acc[n.status] = (acc[n.status] ?? 0) + 1
            return acc
          }, {}),
          mastery: masteryBySubject(mistakes),
          weakest: weakestChapters(mistakes, 6),
          today: computeToday(sessions, mistakes, cfg),
          subjects: cfg.subjects.map((s) => ({ id: s.id, name: s.name })),
        }
      },
    },
    {
      name: 'kaoyan_plan_get',
      description: '取今日状态：距考试天数、阶段、今日完成度、待复习数。',
      parameters: { type: 'object', properties: {} },
      execute: async (_args: any, exec: any) => {
        const store = storeForAgent(exec?.agent)
        const cfg = await cfgOf(store)
        const [mistakes, sessions] = await Promise.all([store.listMistakes(), store.listSessions()])
        const phase = computePhase(cfg.profile.examDate)
        return {
          daysLeft: phase.daysLeft,
          phase: phase.label,
          examDate: cfg.profile.examDate,
          cohort: cfg.profile.cohort,
          today: computeToday(sessions, mistakes, cfg),
          dueReview: mistakes.filter((m) => isDue(m, todayString())).length,
        }
      },
    },
  ]

  let okCount = 0
  for (const d of defs) {
    try {
      ctx.effect(
        () =>
          ctx.tools.register(
            {
              name: d.name,
              description: d.description,
              parameters: d.parameters,
              output,
              execute: (args: any, exec: any) => d.execute(args, exec),
            },
            // 只在已绑定的工作区里登记。不在范围内的会话，
            // 工具**根本不存在**——模型看不到 schema，也就谈不上「判断要不要用」。
            // 之前是无条件注册，任何工作区里都有 9 个 kaoyan_* 工具摆在工具表里，
            // 既占 token，又会在工程对话里被模型顺手拿来「沉淀」。
            { when: (context: any) => allows(context?.agent) },
          ),
        `kaoyan: tool ${d.name}`,
      )
      okCount++
    } catch (e) {
      ctx.logger?.warn?.(`[kaoyan] 注册工具失败 ${d.name}：${String(e)}`)
    }
  }
  ctx.logger?.info?.(`[kaoyan] 已注册 ${okCount} / ${defs.length} 个 AI 工具（仅绑定工作区可见）`)
}

export { KaoyanStore, DATA_VERSION }
export { isInsideWorkspace, normalizeWorkspacePath, parseWorkspaceList } from './core/workspace.js'
export {
  BINDING_SCHEMA,
  bindingLabel,
  isBound,
  parseBindingFile,
  resolveBoundWorkspace,
} from './core/binding.js'
