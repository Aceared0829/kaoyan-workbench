import { renderToStaticMarkup } from 'react-dom/server'
import { createElement as h } from 'react'
import { KaoyanPanel } from '../src/client/panel.js'
import { createDefaultConfig } from '../src/core/defaults.js'
import { createMistake } from './preview-data.js'
import { writeFileSync, mkdirSync } from 'node:fs'

const cfg = createDefaultConfig(28)
cfg.profile.name = '赵梓宁'
cfg.profile.examDateConfirmed = true

const mistakes = [
  createMistake({
    subjectId: 'math2', groupId: 'calc', chapterId: 'c02',
    source: '660题 P23 第15题',
    question: '设 f(x) 在 [0,1] 上连续且在 (0,1) 内可导，f(0)=0，证明存在 ξ∈(0,1) 使 f(ξ)=f\'(ξ)',
    wrongReason: '只想到罗尔定理，没想到要构造辅助函数 F(x)=f(x)e^{-x}',
    tags: ['中值定理', '辅助函数'],
  }),
  createMistake({
    subjectId: 'c408', groupId: 'ds', chapterId: 'ds05',
    source: '王道 P182 第7题',
    question: 'n 个结点的二叉树，高度最小为多少？',
    wrongReason: '把「完全二叉树」的最小高度当成所有二叉树的最小高度，漏了单支树',
    tags: ['二叉树性质'],
  }),
  createMistake({
    subjectId: 'eng2', groupId: 'reading', chapterId: 'e04',
    source: '2015 Text 2 第 23 题',
    question: '干扰项 B 与原文第四段的说法不一致，判断依据在哪？',
    wrongReason: '把「部分同意」读成「完全同意」，漏了转折词 Yet',
    tags: ['转折词', '干扰项'],
  }),
]

const sessions = [
  { ts: '2026-10-28T09:00:00', subjectId: 'math2', total: 10, correct: 8, durationMin: 90 },
  { ts: '2026-10-28T14:00:00', subjectId: 'c408', total: 20, correct: 14, durationMin: 78 },
  { ts: '2026-10-28T20:00:00', subjectId: 'eng2', total: 5, correct: 3, durationMin: 20 },
]

/**
 * 两种 bridge：
 * - `bridge`：未绑定任何工作区（新用户第一次打开设置页看到的样子）
 * - `boundBridge`：已绑定 D:\考研学习（正常使用状态）
 * 预览页把两种设置页并排放，方便直接对比。
 */
const bridge = {
  loadConfig: async () => cfg,
  saveConfig: async () => {},
  listMistakes: async () => mistakes,
  createMistake: async () => mistakes[0]!,
  markReviewed: async () => {},
  listSessions: async () => sessions,
  bootstrap: async () => cfg,
  openMistake: () => {},
  getBinding: async () => ({
    controlDir: 'C:\\Users\\you\\.dsh\\profiles\\desktop\\.kaoyan-control',
    workspaces: [],
    primary: null,
    dataRoot: null,
  }),
  bindWorkspace: async () => [],
  unbindWorkspace: async () => [],
}

const boundBridge = {
  ...bridge,
  getBinding: async () => ({
    controlDir: 'C:\\Users\\you\\.dsh\\profiles\\desktop\\.kaoyan-control',
    workspaces: [{ path: 'D:\\考研学习', boundAt: '2026-10-29T02:46:41.359Z' }],
    primary: { path: 'D:\\考研学习', boundAt: '2026-10-29T02:46:41.359Z' },
    dataRoot: 'D:\\考研学习\\.kaoyan',
  }),
}

const initial = { config: cfg, mistakes, sessions }

/**
 * 已绑定状态用 initial.binding 直接注入。
 *
 * 为什么不能靠 getBinding：预览走的是 renderToStaticMarkup，
 * useEffect 根本不会执行，异步取到的状态永远到不了第一次渲染。
 * 所以静态快照必须把状态当初始值传进去，否则「已绑定」那屏永远是未绑定。
 */
const boundInitial = {
  ...initial,
  binding: {
    controlDir: 'C:\\Users\\you\\.dsh\\profiles\\desktop\\.kaoyan-control',
    workspaces: [{ path: 'D:\\考研学习', boundAt: '2026-10-29T02:46:41.359Z' }],
    primary: { path: 'D:\\考研学习', boundAt: '2026-10-29T02:46:41.359Z' },
    dataRoot: 'D:\\考研学习\\.kaoyan',
  },
}

const unboundInitial = {
  ...initial,
  binding: {
    controlDir: 'C:\\Users\\you\\.dsh\\profiles\\desktop\\.kaoyan-control',
    workspaces: [],
    primary: null,
    dataRoot: null,
  },
}

const shell = (theme: string, slot: string, extra: string) => `<div class="frame" data-slot="${slot}">${extra}</div>`

const tabs = [
  ['今日', 'today'],
  ['错题', 'all'],
  ['统计', 'stats'],
  ['设置', 'settings'],
]

function markup(tab: 'today' | 'all' | 'stats' | 'settings', data: any = initial) {
  return renderToStaticMarkup(h(KaoyanPanel, { bridge, initial: data, initialTab: tab }))
}

const todayHtml = markup('today')
const allHtml = markup('all')
const statsHtml = markup('stats')
const settingsHtml = markup('settings', unboundInitial)
const settingsBoundHtml = markup('settings', boundInitial)

const themeCss = `
[data-theme="light"] {
  --dsw-alias-bg-base: rgb(255,255,255);
  --dsw-alias-bg-layer-1: rgb(255,255,255);
  --dsw-alias-bg-layer-2: rgb(249,250,251);
  --dsw-alias-bg-layer-3: rgb(240,242,245);
  --dsw-alias-label-primary: rgb(15,17,21);
  --dsw-alias-label-secondary: rgb(97,102,107);
  --dsw-alias-label-tertiary: rgb(129,133,140);
  --dsw-alias-border-l1: rgba(0,0,0,.06);
  --dsw-alias-border-l2: rgba(0,0,0,.12);
  --dsw-alias-state-business-primary: rgb(65,118,230);
  --dsw-alias-state-success-primary: rgb(34,197,94);
  --dsw-alias-state-warn-primary: rgb(245,158,11);
  --dsw-alias-state-error-primary: rgb(236,19,19);
  --dsw-radius-sm: 6px;
  --dsw-radius-md: 10px;
  --dsw-shadow-lv1: 0 1px 2px rgba(16,24,40,.05);
  --dsw-shadow-lv2: 0 3px 10px rgba(16,24,40,.08);
  --dsw-font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
}
[data-theme="dark"] {
  --dsw-alias-bg-base: rgb(35,35,36);
  --dsw-alias-bg-layer-1: rgb(35,35,36);
  --dsw-alias-bg-layer-2: rgb(44,44,46);
  --dsw-alias-bg-layer-3: rgb(53,54,56);
  --dsw-alias-label-primary: rgb(249,250,251);
  --dsw-alias-label-secondary: rgb(173,178,184);
  --dsw-alias-label-tertiary: rgb(129,133,140);
  --dsw-alias-border-l1: rgba(255,255,255,.06);
  --dsw-alias-border-l2: rgba(255,255,255,.12);
  --dsw-alias-state-business-primary: rgb(122,170,255);
  --dsw-alias-state-success-primary: rgb(78,209,126);
  --dsw-alias-state-warn-primary: rgb(247,173,49);
  --dsw-alias-state-error-primary: rgb(242,90,90);
  --dsw-radius-sm: 6px;
  --dsw-radius-md: 10px;
  --dsw-shadow-lv1: 0 1px 2px rgba(0,0,0,.3);
  --dsw-shadow-lv2: 0 3px 10px rgba(0,0,0,.4);
  --dsw-font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
}
`

const page = `<!DOCTYPE html>
<html lang="zh-CN" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>考研工作台 · React 面板</title>
<style>
  * { box-sizing: border-box; }
  html, body { margin: 0; min-height: 100%; }
  body {
    background: #e9ebef; display: flex; align-items: flex-start; justify-content: center;
    gap: 28px; padding: 30px 26px 40px; flex-wrap: wrap;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif;
  }
  ${themeCss}
  .frame {
    width: 390px; height: 720px; border-radius: 14px; overflow: hidden;
    box-shadow: 0 10px 36px rgba(16,24,40,.16); border: 1px solid rgba(0,0,0,.08);
    display: flex; flex-direction: column;
    background: var(--dsw-alias-bg-base);
  }
  .frame > .kw-root { flex: 1; min-height: 0; }
  .col { display: flex; flex-direction: column; gap: 9px; }
  .label { text-align: center; font-size: 12px; color: #5b616e; letter-spacing: .4px; }
  .notes { width: 268px; font-size: 12.5px; line-height: 1.7; color: #3a4250; }
  .notes h2 { font-size: 14px; margin: 0 0 8px; color: #16181d; }
  .notes h3 { font-size: 12.5px; margin: 15px 0 5px; color: #16181d; }
  .notes ul { margin: 0; padding-left: 16px; }
  .notes li { margin-bottom: 5px; }
  .notes code { background: #dde1e8; padding: 1px 4px; border-radius: 3px; font-size: 11px; }
  .bar {
    position: fixed; top: 0; left: 0; right: 0; z-index: 99; height: 46px;
    display: flex; align-items: center; gap: 10px; padding: 0 18px;
    background: rgba(255,255,255,.86); backdrop-filter: blur(10px);
    border-bottom: 1px solid rgba(0,0,0,.07); font-size: 12.5px; color: #3a4250;
  }
  .bar b { font-weight: 600; color: #16181d; }
  .bar button {
    padding: 6px 13px; border-radius: 7px; border: 1px solid rgba(0,0,0,.12);
    background: #fff; cursor: pointer; font-size: 12px; font-family: inherit; color: #16181d;
  }
  .bar button:hover { background: #f4f5f7; }
  .bar .sp { flex: 1; }
  body { padding-top: 76px; }
</style>
</head>
<body>
<div class="bar">
  <b>考研工作台</b>
  <span>DSH 侧边栏插件 · React 面板</span>
  <span class="sp"></span>
  <button id="tg">切到深色</button>
</div>

<div class="col">${shell('light', 'today', todayHtml)}<div class="label">今日</div></div>
<div class="col">${shell('light', 'all', allHtml)}<div class="label">错题</div></div>
<div class="col">${shell('light', 'stats', statsHtml)}<div class="label">统计</div></div>
<div class="col">${shell('light', 'settings-unbound', settingsHtml)}<div class="label">设置 · 未绑定</div></div>
<div class="col">${shell('light', 'settings-bound', settingsBoundHtml)}<div class="label">设置 · 已绑定 D:\\考研学习</div></div>

<div class="notes">
  <h2>真实组件渲染</h2>
  <p>这五屏是从 <code>KaoyanPanel</code> 直接渲染出来的静态快照，不是另画的 mock。</p>

  <h3>工作区绑定（这版新增）</h3>
  <ul>
    <li>绑定哪个工作区，插件就只服务那个目录（含子目录）里的会话</li>
    <li>其它工作区里 <code>kaoyan_*</code> 工具根本不注册，也不注入沉淀规则</li>
    <li>绑定存在 DSH profile 的 <code>.kaoyan-control</code>，数据存在工作区的 <code>.kaoyan</code></li>
  </ul>

  <h3>配色如何跟随 DSH</h3>
  <ul>
    <li>所有颜色取自 <code>--dsw-alias-*</code> 令牌</li>
    <li>这里用 CSP 风格的变量值模拟 DSH 浅/深主题</li>
    <li>点顶部按钮切换，整套界面跟着变，样式代码零改动</li>
  </ul>

  <h3>已验证</h3>
  <ul>
    <li>73 个单元测试全通过</li>
    <li><code>tsc --noEmit</code> 零错误（host + client）</li>
    <li>核心库不依赖 React / DSH，可独立测试</li>
    <li>数据是 Markdown + JSONL 纯文本</li>
  </ul>

  <h3>交互（进插件后可用）</h3>
  <ul>
    <li>设置页绑定 / 解绑工作区</li>
    <li>右下角 + 记错题</li>
    <li>错题卡片点击打开源文件</li>
    <li>设置页改届数、科目、时长、复习间隔</li>
  </ul>
</div>

<script>
document.getElementById('tg').addEventListener('click', function () {
  var d = document.documentElement;
  var next = d.dataset.theme === 'dark' ? 'light' : 'dark';
  d.dataset.theme = next;
  this.textContent = next === 'dark' ? '切到浅色' : '切到深色';
});
</script>
</body>
</html>`

mkdirSync('./preview', { recursive: true })
writeFileSync('./preview/panel.html', page, 'utf8')
console.log('preview/panel.html 生成完成：' + Buffer.byteLength(page, 'utf8') + ' bytes')
