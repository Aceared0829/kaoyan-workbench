/**
 * 单屏截图：把 preview/panel.html 里某一屏单独渲染出来，便于看清细节。
 *
 * 存在的理由：整页五屏并排时每屏只有 390px 宽，设置页里的
 * 绑定区细节（路径省略、标签对齐）看不清。这个脚本按 data-slot
 * 抽出一屏，套上同样的主题变量，输出一个独立 HTML。
 *
 * 跑法：node ./scripts/extract-frame.mjs settings-bound ./preview/frame-settings.html
 */
import { readFileSync, writeFileSync } from 'node:fs'

const slot = process.argv[2] ?? 'settings-bound'
const out = process.argv[3] ?? './preview/frame.html'

const html = readFileSync('preview/panel.html', 'utf8')
const marker = `data-slot="${slot}"`
const start = html.indexOf(marker)
if (start < 0) {
  console.error(`找不到 data-slot="${slot}"`)
  process.exit(1)
}

// frame 结束：下一个 data-slot 或页面结束
const slots = ['today', 'all', 'stats', 'settings-unbound', 'settings-bound']
const nexts = slots.map((s) => html.indexOf(`data-slot="${s}"`, start + marker.length)).filter((i) => i > start)
const end = nexts.length > 0 ? Math.min(...nexts) : html.length

// 取出这一屏内部的完整结构（含它自己的 <style>），去掉外层 frame 的 div 包裹
let body = html.slice(start + marker.length, end)
// body 现在以 `">` 开头（frame 的属性收尾），到最后一个 </div> 结束
const gt = body.indexOf('>')
if (gt >= 0) body = body.slice(gt + 1)
const lastClose = body.lastIndexOf('</div>')
if (lastClose >= 0) body = body.slice(0, lastClose)

// 复用整页里的主题变量定义
const themeStart = html.indexOf('[data-theme="light"]')
const themeEnd = html.indexOf('</style>', themeStart)
const themeCss = themeStart >= 0 ? html.slice(themeStart, themeEnd) : ''

const page = `<!DOCTYPE html>
<html lang="zh-CN" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>考研工作台 · ${slot}</title>
<style>
  * { box-sizing: border-box; }
  html, body { margin: 0; height: 100%; }
  body {
    background: #e9ebef; display: flex; align-items: center; justify-content: center;
    padding: 24px;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif;
  }
  ${themeCss}
  .frame {
    width: 390px; height: 860px; border-radius: 14px; overflow: hidden;
    box-shadow: 0 10px 36px rgba(16,24,40,.16); border: 1px solid rgba(0,0,0,.08);
    display: flex; flex-direction: column;
    background: var(--dsw-alias-bg-base);
  }
  .frame > .kw-root { flex: 1; min-height: 0; }
</style>
</head>
<body>
<div class="frame">${body}</div>
</body>
</html>`

writeFileSync(out, page, 'utf8')
console.log(`${out} 生成完成：${Buffer.byteLength(page, 'utf8')} bytes`)
