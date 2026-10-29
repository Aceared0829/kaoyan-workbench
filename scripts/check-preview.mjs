/**
 * 检查生成的 preview/panel.html 里，五个屏幕是否各自渲染成了预期状态。
 *
 * 存在的理由：预览是 renderToStaticMarkup 出来的静态快照，
 * 「已绑定」那屏必须靠 initial.binding 注入——
 * 如果注入没打通，那一屏会静默地渲染成「未绑定」，
 * 而肉眼只看截图很容易以为没问题。这个脚本就是防这种静默降级。
 */
import { readFileSync } from 'node:fs'

const html = readFileSync('preview/panel.html', 'utf8')
const slots = ['today', 'all', 'stats', 'settings-unbound', 'settings-bound']

/** 按 data-slot 切出每一屏的 HTML */
function frameOf(slot) {
  const marker = `data-slot="${slot}"`
  const start = html.indexOf(marker)
  if (start < 0) return null
  const nextSlot = slots.map((s) => html.indexOf(`data-slot="${s}"`, start + marker.length)).filter((i) => i > start)
  const end = nextSlot.length > 0 ? Math.min(...nextSlot) : html.length
  const raw = html.slice(start, end)
  // 每屏都内联了一份 <style>（同一个 PANEL_CSS），类名在 CSS 文本里也会出现，
  // 直接搜类名会把「只存在于样式表」误判成「真的渲染了」。
  // 所以只检查最后一个 </style> 之后的实际 DOM。
  const bodyStart = raw.lastIndexOf('</style>')
  return bodyStart >= 0 ? raw.slice(bodyStart) : raw
}

const checks = [
  { slot: 'settings-unbound', must: ['kw-bind-empty', '还没有绑定工作区'], mustNot: ['kw-bind-row'] },
  { slot: 'settings-bound', must: ['kw-bind-row', '考研学习', '数据目录'], mustNot: ['kw-bind-empty'] },
]

let failed = 0
for (const slot of slots) {
  const frame = frameOf(slot)
  if (frame === null) {
    console.log(`✗ 找不到屏：${slot}`)
    failed++
    continue
  }
  console.log(`✓ 存在屏：${slot}`)
}

for (const c of checks) {
  const frame = frameOf(c.slot)
  if (frame === null) continue
  for (const token of c.must) {
    if (!frame.includes(token)) {
      console.log(`✗ ${c.slot} 缺少「${token}」`)
      failed++
    }
  }
  for (const token of c.mustNot ?? []) {
    if (frame.includes(token)) {
      console.log(`✗ ${c.slot} 不该出现「${token}」`)
      failed++
    }
  }
}

// 任何一屏都不该停在「读取中」——静态快照必须给出确定状态
if (html.includes('正在读取绑定状态')) {
  console.log('✗ 有屏停在「正在读取绑定状态」，说明 initial.binding 没注入')
  failed++
}

if (failed > 0) {
  console.log(`\n${failed} 项不符合预期`)
  process.exit(1)
}
console.log('\n预览状态全部符合预期')
