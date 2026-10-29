/**
 * Host 侧冒烟测试：用尽量贴近真实 Cordis 的假 ctx 跑一遍 apply。
 *
 * 真实接口形状（这次要验证的就是它，之前脚本用的是一套并不存在的 API，
 * 所以「冒烟通过」和「宿主里异常」会同时成立）：
 * - ctx.effect(fn, label)           —— 注册副作用，fn 返回 disposer
 * - ctx.connection.fetch.register({ path, methods, requestBody, fetch }) —— 精确 Fetch 路由
 * - ctx.tools.register({ name, description, parameters, output: { schema, render }, execute }, { when })
 * - ctx.systemPrompt.section({ name, order, text, interpolate })
 *
 * 本版新增的重点是**工作区绑定**：
 * 绑定目录里的会话能看到工具和沉淀规则，绑定目录外的一律看不到。
 */
import { mkdtemp, rm, readFile, readdir, mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from '../lib/index.js'

const tmp = await mkdtemp(join(tmpdir(), 'kaoyan-smoke-'))
const controlDir = join(tmp, 'control')
const workspace = join(tmp, 'workspace')
await mkdir(controlDir, { recursive: true })
await mkdir(join(workspace, '.kaoyan'), { recursive: true })

// 绑定「workspace」这个临时目录；用它冒充考研工作区，避免动真实数据
await writeFile(
  join(controlDir, 'bindings.json'),
  JSON.stringify(
    { schema: 'kaoyan.binding.v1', workspaces: [{ path: workspace, boundAt: new Date().toISOString() }] },
    null,
    2,
  ),
)

const routes = new Map()
const tools = new Map()
const sections = []
const logs = []
const disposers = []

const fail = (msg) => {
  console.error('FAIL: ' + msg)
  process.exitCode = 1
}
const ok = (msg) => console.log('OK ' + msg)

const connection = {
  fetch: {
    register(route) {
      if (typeof route.path !== 'string' || !route.path.startsWith('/api/')) {
        throw new Error('route.path 必须是以 /api 开头的绝对路径')
      }
      for (const method of route.methods) {
        if (!['GET', 'HEAD', 'POST'].includes(method)) throw new Error('不支持的方法：' + method)
      }
      if (route.requestBody !== 'buffered' && route.requestBody !== 'streaming') {
        throw new Error('requestBody 非法')
      }
      routes.set(route.path, route)
      return async () => {
        routes.delete(route.path)
      }
    },
  },
}

const ctx = {
  logger: {
    info: (m) => logs.push('INFO ' + (typeof m === 'function' ? m() : m)),
    warn: (m) => logs.push('WARN ' + (typeof m === 'function' ? m() : m)),
    error: (m) => logs.push('ERROR ' + (typeof m === 'function' ? m() : m)),
  },
  effect(fn, label) {
    const dispose = fn()
    disposers.push({ label, dispose })
    return dispose
  },
  on() {
    return () => {}
  },
  get() {
    return undefined
  },
  reflect: { get: () => undefined },
  connection,
  systemPrompt: {
    section(s) {
      sections.push(s)
      return () => {
        const i = sections.indexOf(s)
        if (i >= 0) sections.splice(i, 1)
      }
    },
  },
  tools: {
    register(def, options) {
      // 真宿主会在这里校验 name / description / parameters / output.schema / execute
      if (typeof def.name !== 'string' || def.name === '') throw new Error('工具缺 name')
      if (typeof def.description !== 'string' || def.description === '') throw new Error(def.name + ' 缺 description')
      if (typeof def.parameters !== 'object' || def.parameters === null) throw new Error(def.name + ' 缺 parameters')
      if (typeof def.execute !== 'function') throw new Error(def.name + ' 缺 execute')
      const out = def.output
      if (!out || typeof out !== 'object' || typeof out.render !== 'function' || typeof out.schema !== 'object') {
        throw new Error(def.name + ' 的 output 必须是 { schema, render }')
      }
      if (def.handler !== undefined) throw new Error(def.name + ' 用了不存在的 handler 字段')
      tools.set(def.name, { def, options })
      return () => {
        tools.delete(def.name)
      }
    },
  },
}

apply(ctx, { controlDir })

// ── 断言 ──
if (routes.size >= 9) ok('路由注册 ' + routes.size + ' 条')
else fail('路由太少：' + routes.size)

if (tools.size >= 6) ok('AI 工具注册 ' + tools.size + ' 个')
else fail('工具太少：' + tools.size)

// ── 绑定门控：这是本版的核心 ──
const agentIn = { session: { id: 's-in', header: { cwd: join(workspace, '408', '第5章') } } }
const agentOut = { session: { id: 's-out', header: { cwd: join(tmp, 'some-other-project') } } }
const anyTool = [...tools.values()][0]

if (typeof anyTool?.options?.when === 'function') {
  ok('工具带 when 门控')
  if ((await anyTool.options.when({ agent: agentIn })) === true) ok('绑定工作区内 → 工具可见')
  else fail('绑定工作区内的会话竟然看不到工具')

  if ((await anyTool.options.when({ agent: agentOut })) === false) ok('绑定工作区外 → 工具不可见')
  else fail('绑定工作区外的会话竟然能看到工具（这就是会在工程对话里乱记的原因）')

  if ((await anyTool.options.when({ agent: { session: {} } })) === false) ok('没有目录证据 → 工具不可见')
  else fail('没有 cwd 的会话不该看到工具')
} else {
  fail('工具没有 when 门控')
}

// ── 沉淀规则按会话注入 ──
const capture = sections.find((s) => s.name === 'kaoyan-workbench/capture')
if (!capture) fail('没注入沉淀规则 section')
else {
  const inText = typeof capture.text === 'function' ? capture.text({ agent: agentIn }) : capture.text
  const outText = typeof capture.text === 'function' ? capture.text({ agent: agentOut }) : capture.text
  if (typeof inText === 'string' && inText.includes('必须沉淀')) ok('绑定工作区内 → 沉淀规则有内容')
  else fail('绑定工作区内的沉淀规则是空的')
  if (outText === '') ok('绑定工作区外 → 沉淀规则为空（等于不存在）')
  else fail('绑定工作区外竟然也有沉淀规则')
}

const call = async (path, body) => {
  const route = routes.get(path)
  if (!route) throw new Error('没有路由：' + path)
  const method = body === undefined ? 'GET' : 'POST'
  if (!route.methods.includes(method)) throw new Error(path + ' 未声明方法 ' + method)
  const request = new Request('http://127.0.0.1' + path, {
    method,
    ...(method === 'POST' ? { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } } : {}),
  })
  const response = await route.fetch(request)
  if (!(response instanceof Response)) throw new Error(path + ' 没返回 Response')
  return { status: response.status, body: await response.json() }
}

// ── /binding 路由 ──
const bindingGet = await call('/api/kaoyan/binding')
if (bindingGet.body.ok && bindingGet.body.value.workspaces.length === 1) ok('/binding 读到 1 个绑定')
else fail('/binding 读不到绑定：' + JSON.stringify(bindingGet.body))

const bindBad = await call('/api/kaoyan/binding', { action: 'bind', path: join(tmp, 'no-such-dir') })
if (bindBad.body.ok === false) ok('绑定不存在目录被拒：' + bindBad.body.error)
else fail('绑定不存在目录竟然通过了')

const bindNew = await call('/api/kaoyan/binding', { action: 'bind', path: join(tmp, 'workspace-2') })
if (bindNew.body.ok === false) ok('绑定不存在目录（workspace-2）也被拒')
else fail('workspace-2 不存在却绑成功了')

const unbind = await call('/api/kaoyan/binding', { action: 'unbind', path: workspace })
if (unbind.body.ok && unbind.body.value.workspaces.length === 0) ok('解绑成功')
else fail('解绑失败：' + JSON.stringify(unbind.body))

const disk = JSON.parse(await readFile(join(controlDir, 'bindings.json'), 'utf8'))
if (disk.workspaces.length === 0) ok('解绑已落盘')
else fail('解绑没落盘')

// 解绑后工具门控应立即失效（绑定表是内存缓存 + 落盘同步的）
if ((await anyTool.options.when({ agent: agentIn })) === false) ok('解绑后工具立即不可见')
else fail('解绑后工具仍然可见')

// 绑定回来，继续后面的数据用例
await call('/api/kaoyan/binding', { action: 'bind', path: workspace })

// 1) bootstrap
const boot = await call('/api/kaoyan/bootstrap', { cohort: 28, preset: '22408' })
if (!boot.body.ok) fail('bootstrap 失败：' + boot.body.error)
else ok('bootstrap，科目数 = ' + boot.body.value.subjects.length)

// 2) config 真的落盘到绑定的工作区
const cfg = JSON.parse(await readFile(join(workspace, '.kaoyan', 'config.json'), 'utf8'))
if (cfg.profile.cohort !== 28) fail('config 里届数不对：' + cfg.profile.cohort)
else ok('config.json 落在绑定工作区里，届数 = ' + cfg.profile.cohort)

// 3) 记错题
const added = await call('/api/kaoyan/mistakes', {
  subjectId: 'math2',
  chapterId: 'c02',
  source: '660题 P23 第15题',
  wrongReason: '只想到罗尔定理，没想到构造辅助函数',
  tags: ['中值定理'],
})
if (!added.body.ok) fail('记错题失败：' + added.body.error)
else ok('记错题：' + added.body.value.id)

// 4) 错题文件是 Markdown + frontmatter
const files = await readdir(join(workspace, '.kaoyan', 'mistakes'))
if (files.length !== 1) fail('错题目录文件数不对：' + files.length)
else {
  const md = await readFile(join(workspace, '.kaoyan', 'mistakes', files[0]), 'utf8')
  if (!md.startsWith('---')) fail('不是 frontmatter 格式')
  else ok('错题是 Markdown：' + files[0])
}

// 5) 空错因要拦
const bad = await call('/api/kaoyan/mistakes', { subjectId: 'math2', wrongReason: '' })
if (bad.body.ok) fail('空错因竟然通过了')
else if (bad.status !== 200) fail('校验失败应回 200 + ok:false，实际 ' + bad.status)
else ok('空错因被拦')

// 6) today
const today = await call('/api/kaoyan/today')
if (!today.body.ok) fail('today 失败')
else ok('today：' + today.body.value.phase.label + ' ' + today.body.value.phase.daysLeft + ' 天')

// 7) 复习
const reviewed = await call('/api/kaoyan/mistakes/review', { id: added.body.value.id, mastered: false })
if (!reviewed.body.ok) fail('复习失败：' + reviewed.body.error)
else ok('复习：nextReview=' + reviewed.body.value.nextReview)

// 8) 未声明的方法
const route = routes.get('/api/kaoyan/mistakes')
const notAllowed = await route.fetch(new Request('http://127.0.0.1/api/kaoyan/mistakes', { method: 'HEAD' }))
if (notAllowed.status !== 405) fail('HEAD 应回 405，实际 ' + notAllowed.status)
else ok('未声明方法回 405')

// 9) AI 工具能跑，并且数据写进会话自己的工作区
const addTool = tools.get('kaoyan_mistake_add')?.def
const toolResult = await addTool.execute(
  {
    subjectId: 'c408',
    chapterId: 'ds05',
    source: '王道 P182 第7题',
    wrongReason: '把完全二叉树的最小高度当成所有二叉树的最小高度',
  },
  { agent: agentIn },
)
if (!toolResult.ok) fail('AI 工具失败')
else ok('AI 工具 kaoyan_mistake_add：' + toolResult.summary)

const stats = await tools.get('kaoyan_stats').def.execute({}, { agent: agentIn })
if (stats.totalMistakes !== 2) fail('统计错题数不对：' + stats.totalMistakes)
else ok('AI 工具 kaoyan_stats：共 ' + stats.totalMistakes + ' 道')

// 10) 知识库
const note = await tools.get('kaoyan_note_add').def.execute(
  {
    subjectId: 'c408',
    chapterId: 'ds02',
    title: '循环链表：尾指针与 O(1) 合并',
    body: '用尾指针代替头指针，合并两个循环链表只需 O(1)。',
    pitfalls: '判空是 rear.next === rear，不是 rear === null。',
  },
  { agent: agentIn },
)
if (!note.ok) fail('知识点入库失败：' + note.error)
else ok('知识点入库：' + note.title)

const queried = await tools.get('kaoyan_note_query').def.execute({ keyword: '循环链表' }, { agent: agentIn })
if (queried.total !== 1) fail('知识库查询数量不对：' + queried.total)
else ok('知识库查询命中 1 条')

// 11) 卸载要干净（HMR / 重载不能留下重复路由）
for (const d of disposers) await d.dispose?.()
if (tools.size === 0) ok('卸载后工具已清空')
else fail('卸载后仍有工具：' + tools.size)

console.log('\n--- 日志 ---')
for (const l of logs) console.log('  ' + l)

await rm(tmp, { recursive: true, force: true })
console.log('\n清理临时目录完成')
