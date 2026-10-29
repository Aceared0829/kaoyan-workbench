/**
 * 面板样式。
 *
 * 原则：
 * 1. 全部走 DSH 的设计令牌（--dsw-alias-*），不硬编色值，跟随明暗主题。
 * 2. 层级靠「底色 + 边框 + 圆角」表达，不靠重阴影——和学习类工具的气质相符。
 * 3. 所有交互都有过渡，hover / active 有明确反馈，不出现「点了没反应」。
 * 4. 数字统一 tabular-nums，避免刷新时宽度跳动。
 *
 * 用模板字符串写，而不是转义字符串——样式是需要反复改的东西，
 * 可读性比少几个字节重要。
 */

export const PANEL_CSS = `
.kw-root {
  --kw-bg: var(--dsw-alias-bg-base, #ffffff);
  --kw-bg-1: var(--dsw-alias-bg-layer-1, #ffffff);
  --kw-bg-2: var(--dsw-alias-bg-layer-2, #f7f8fa);
  --kw-bg-3: var(--dsw-alias-bg-layer-3, #eef0f4);
  --kw-ink: var(--dsw-alias-label-primary, #16181d);
  --kw-ink-2: var(--dsw-alias-label-secondary, #5b616e);
  --kw-ink-3: var(--dsw-alias-label-tertiary, #8b92a1);
  --kw-line: var(--dsw-alias-border-l1, rgba(0,0,0,.06));
  --kw-line-2: var(--dsw-alias-border-l2, rgba(0,0,0,.10));
  --kw-accent: var(--dsw-alias-state-business-primary, #4176e6);
  --kw-accent-soft: color-mix(in srgb, var(--dsw-alias-state-business-primary, #4176e6) 12%, transparent);
  --kw-danger: var(--dsw-alias-state-error-primary, #ec1313);
  --kw-success: var(--dsw-alias-state-success-primary, #22c55e);
  --kw-warn: var(--dsw-alias-state-warn-primary, #f59e0b);
  --kw-r-sm: var(--dsw-radius-sm, 6px);
  --kw-r-md: var(--dsw-radius-md, 10px);
  --kw-r-lg: 14px;
  --kw-shadow-sm: 0 1px 2px rgba(0,0,0,.04);
  --kw-shadow-md: 0 4px 16px rgba(0,0,0,.08);

  height: 100%;
  display: flex;
  flex-direction: column;
  background: var(--kw-bg);
  color: var(--kw-ink);
  font-size: 13px;
  line-height: 1.55;
  font-family: var(--dsw-font-family, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif);
  overflow: hidden;
  position: relative;
  -webkit-font-smoothing: antialiased;
}

/* ── 顶栏 ── */
.kw-topbar {
  flex: 0 0 auto; height: 44px; display: flex; align-items: center; gap: 6px;
  padding: 0 12px; border-bottom: 1px solid var(--kw-line);
  backdrop-filter: saturate(1.4);
}
.kw-topbar .kw-title { font-weight: 650; font-size: 13.5px; letter-spacing: .2px; }
.kw-topbar .kw-sp { flex: 1; }
.kw-iconbtn {
  width: 28px; height: 28px; border-radius: var(--kw-r-sm); border: none;
  background: transparent; color: var(--kw-ink-2); cursor: pointer;
  display: grid; place-items: center; transition: background .16s, color .16s, transform .12s;
}
.kw-iconbtn:hover { background: var(--kw-bg-3); color: var(--kw-ink); }
.kw-iconbtn:active { transform: scale(.94); }
.kw-iconbtn svg { width: 15px; height: 15px; }

/* ── 主体 ── */
.kw-body { flex: 1; overflow-y: auto; padding: 14px 12px 88px; scroll-behavior: smooth; }
.kw-body::-webkit-scrollbar { width: 8px; }
.kw-body::-webkit-scrollbar-thumb { background: var(--kw-line-2); border-radius: 4px; }
.kw-body::-webkit-scrollbar-thumb:hover { background: var(--kw-ink-3); }

/* ── 倒计时 Hero ── */
.kw-hero {
  position: relative; overflow: hidden;
  background: linear-gradient(140deg, var(--kw-bg-2), var(--kw-bg-3));
  border: 1px solid var(--kw-line); border-radius: var(--kw-r-lg);
  padding: 16px 16px 14px; margin-bottom: 18px;
}
.kw-hero::after {
  content: ''; position: absolute; top: -40%; right: -12%;
  width: 160px; height: 160px; border-radius: 50%;
  background: radial-gradient(circle, var(--kw-accent-soft), transparent 70%);
  pointer-events: none;
}
.kw-hero-num {
  font-size: 38px; font-weight: 700; line-height: 1.05;
  font-variant-numeric: tabular-nums; letter-spacing: -1px;
}
.kw-hero-unit { font-size: 12px; color: var(--kw-ink-2); margin-left: 6px; }
.kw-hero-stage {
  display: inline-flex; align-items: center; gap: 6px;
  margin-top: 8px; padding: 3px 10px; border-radius: 999px;
  background: var(--kw-bg-1); border: 1px solid var(--kw-line);
  font-size: 11px; color: var(--kw-ink-2);
}
.kw-hero-stage i {
  width: 6px; height: 6px; border-radius: 50%; background: var(--kw-accent);
  box-shadow: 0 0 0 3px var(--kw-accent-soft);
}
.kw-track {
  margin-top: 12px; height: 5px; border-radius: 999px;
  background: var(--kw-line-2); overflow: hidden;
}
.kw-track span {
  display: block; height: 100%; border-radius: 999px;
  background: linear-gradient(90deg, var(--kw-accent), color-mix(in srgb, var(--kw-accent) 55%, var(--kw-success)));
  transition: width .5s cubic-bezier(.4,0,.2,1);
}
.kw-hero-foot {
  display: flex; justify-content: space-between; margin-top: 7px;
  font-size: 10.5px; color: var(--kw-ink-3); font-variant-numeric: tabular-nums;
}

/* ── 分节标题 ── */
.kw-sec { display: flex; align-items: center; gap: 8px; margin: 18px 0 9px; }
.kw-sec:first-child { margin-top: 0; }
.kw-sec-h { font-size: 12px; font-weight: 650; color: var(--kw-ink); letter-spacing: .3px; }
.kw-sec-sp { flex: 1; }
.kw-sec-time { font-size: 11px; color: var(--kw-ink-3); font-variant-numeric: tabular-nums; }
.kw-badge {
  min-width: 18px; height: 18px; padding: 0 6px; border-radius: 999px;
  background: var(--kw-accent-soft); color: var(--kw-accent);
  font-size: 10.5px; font-weight: 650; display: inline-grid; place-items: center;
  font-variant-numeric: tabular-nums;
}

/* ── 科目进度行 ── */
.kw-subj {
  display: flex; align-items: center; gap: 9px;
  padding: 9px 10px; border-radius: var(--kw-r-md);
  transition: background .16s;
}
.kw-subj:hover { background: var(--kw-bg-2); }
.kw-dot { width: 7px; height: 7px; border-radius: 50%; flex: 0 0 auto; }
.kw-subj-name { font-size: 12px; min-width: 52px; }
.kw-subj-bar {
  flex: 1; height: 4px; border-radius: 999px; background: var(--kw-line-2); overflow: hidden;
}
.kw-subj-bar span {
  display: block; height: 100%; border-radius: 999px;
  transition: width .45s cubic-bezier(.4,0,.2,1);
}
.kw-subj-val {
  font-size: 11px; min-width: 46px; text-align: right;
  font-variant-numeric: tabular-nums; color: var(--kw-ink-2);
}
.kw-muted { color: var(--kw-ink-3); }

/* ── 错题卡 ── */
.kw-card {
  position: relative; background: var(--kw-bg-1);
  border: 1px solid var(--kw-line); border-radius: var(--kw-r-lg);
  padding: 11px 12px 10px 14px; margin-bottom: 8px;
  cursor: pointer; transition: border-color .16s, transform .16s, box-shadow .16s;
  overflow: hidden;
}
.kw-card:hover {
  border-color: var(--kw-line-2); box-shadow: var(--kw-shadow-md);
  transform: translateY(-1px);
}
.kw-stripe {
  position: absolute; left: 0; top: 0; bottom: 0; width: 3px; border-radius: 3px 0 0 3px;
}
.kw-card-meta {
  display: flex; align-items: center; gap: 6px;
  font-size: 10.5px; color: var(--kw-ink-3); margin-bottom: 5px;
}
.kw-sub { font-size: 12px; color: var(--kw-ink); line-height: 1.5; margin-bottom: 5px; }
.kw-card-q {
  font-size: 11.5px; color: var(--kw-ink-2); line-height: 1.5;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
}
.kw-card-why {
  font-size: 11.5px; color: var(--kw-ink-2); line-height: 1.55;
  padding: 7px 9px; border-radius: var(--kw-r-sm);
  background: var(--kw-bg-2); margin-top: 6px;
}
.kw-card-foot { display: flex; align-items: center; gap: 6px; margin-top: 8px; flex-wrap: wrap; }
.kw-tag {
  font-size: 10px; padding: 1.5px 7px; border-radius: 999px;
  background: var(--kw-bg-3); color: var(--kw-ink-2);
}
.kw-due { color: var(--kw-warn); font-size: 10.5px; font-weight: 600; }
.kw-ok { color: var(--kw-success); font-size: 10.5px; }

/* ── 空状态 ── */
.kw-empty { text-align: center; padding: 40px 20px; color: var(--kw-ink-3); }
.kw-empty-art {
  font-size: 26px; opacity: .4; margin-bottom: 10px;
  font-weight: 200;
}
.kw-empty p { font-size: 12px; line-height: 1.7; white-space: pre-line; margin: 0; }

/* ── 悬浮按钮 ── */
.kw-fab {
  position: absolute; right: 16px; bottom: 62px;
  width: 44px; height: 44px; border-radius: 50%; border: none;
  background: var(--kw-accent); color: #fff; cursor: pointer;
  display: grid; place-items: center;
  box-shadow: 0 4px 14px color-mix(in srgb, var(--kw-accent) 40%, transparent);
  transition: transform .16s, box-shadow .16s;
  z-index: 5;
}
.kw-fab:hover { transform: scale(1.06); box-shadow: 0 6px 20px color-mix(in srgb, var(--kw-accent) 50%, transparent); }
.kw-fab:active { transform: scale(.96); }
.kw-fab svg { width: 18px; height: 18px; }

/* ── 底部标签栏 ── */
.kw-tabs {
  flex: 0 0 auto; display: flex; align-items: stretch;
  border-top: 1px solid var(--kw-line); background: var(--kw-bg);
  padding: 5px 6px calc(5px + env(safe-area-inset-bottom, 0px));
  gap: 2px;
}
.kw-tab {
  flex: 1; display: flex; flex-direction: column; align-items: center; gap: 3px;
  padding: 6px 2px; border: none; background: transparent; cursor: pointer;
  color: var(--kw-ink-3); font-size: 10.5px; border-radius: var(--kw-r-sm);
  transition: color .16s, background .16s;
  font-family: inherit;
}
.kw-tab svg { width: 17px; height: 17px; }
.kw-tab:hover { background: var(--kw-bg-2); color: var(--kw-ink-2); }
.kw-tab.kw-on { color: var(--kw-accent); font-weight: 600; background: var(--kw-accent-soft); }

/* ── 底部弹层 ── */
.kw-sheet-mask {
  position: absolute; inset: 0; background: rgba(0,0,0,.28);
  display: flex; align-items: flex-end; z-index: 20;
  animation: kw-fade .18s ease;
  backdrop-filter: blur(2px);
}
@keyframes kw-fade { from { opacity: 0 } to { opacity: 1 } }
@keyframes kw-slide { from { transform: translateY(16px); opacity: .6 } to { transform: none; opacity: 1 } }
.kw-sheet, .kw-sheet-inner {
  width: 100%; max-height: 88%; overflow-y: auto;
  background: var(--kw-bg-1); border-radius: 16px 16px 0 0;
  border-top: 1px solid var(--kw-line-2);
  padding: 16px 16px calc(16px + env(safe-area-inset-bottom, 0px));
  animation: kw-slide .22s cubic-bezier(.4,0,.2,1);
}
.kw-sheet { max-height: 88%; }
.kw-sheet-head { display: flex; align-items: center; gap: 8px; margin-bottom: 14px; }
.kw-sheet-head b { font-size: 13.5px; }

/* ── 表单 ── */
.kw-field { margin-bottom: 13px; }
.kw-field label {
  display: block; font-size: 11px; color: var(--kw-ink-2);
  margin-bottom: 5px; font-weight: 550;
}
.kw-field input, .kw-field textarea, .kw-field select {
  width: 100%; box-sizing: border-box;
  padding: 8px 10px; font-size: 12.5px; font-family: inherit;
  color: var(--kw-ink); background: var(--kw-bg-2);
  border: 1px solid var(--kw-line); border-radius: var(--kw-r-sm);
  outline: none; transition: border-color .16s, background .16s;
}
.kw-field input:focus, .kw-field textarea:focus, .kw-field select:focus {
  border-color: var(--kw-accent); background: var(--kw-bg-1);
  box-shadow: 0 0 0 3px var(--kw-accent-soft);
}
.kw-field textarea { resize: vertical; min-height: 62px; line-height: 1.55; }
.kw-hint { font-size: 10.5px; color: var(--kw-ink-3); margin-top: 5px; line-height: 1.5; }
.kw-err {
  font-size: 11.5px; color: var(--kw-danger); margin-bottom: 10px;
  padding: 7px 10px; border-radius: var(--kw-r-sm);
  background: color-mix(in srgb, var(--kw-danger) 10%, transparent);
}

/* ── 按钮 ── */
.kw-btn {
  width: 100%; padding: 9px 14px; font-size: 12.5px; font-family: inherit;
  border-radius: var(--kw-r-sm); border: 1px solid transparent;
  cursor: pointer; transition: background .16s, opacity .16s, transform .12s;
  margin-bottom: 8px;
}
.kw-btn:active { transform: scale(.99); }
.kw-btn:disabled { opacity: .55; cursor: not-allowed; }
.kw-primary { background: var(--kw-accent); color: #fff; font-weight: 600; }
.kw-primary:hover:not(:disabled) { background: color-mix(in srgb, var(--kw-accent) 88%, #000); }
.kw-ghost { background: transparent; color: var(--kw-ink-2); border-color: var(--kw-line-2); }
.kw-ghost:hover { background: var(--kw-bg-2); }

/* ── 设置页 ── */
.kw-group-title {
  font-size: 11px; font-weight: 650; color: var(--kw-ink-3);
  letter-spacing: .4px; margin: 18px 0 7px;
}
.kw-group-title:first-child { margin-top: 0; }
.kw-row {
  display: flex; align-items: center; gap: 10px;
  padding: 10px 11px; border-radius: var(--kw-r-md);
  cursor: pointer; transition: background .16s;
}
.kw-row:hover { background: var(--kw-bg-2); }
.kw-row-ico {
  width: 30px; height: 30px; flex: 0 0 auto; border-radius: var(--kw-r-sm);
  background: var(--kw-bg-3); color: var(--kw-ink-2);
  display: grid; place-items: center;
}
.kw-row-ico svg { width: 15px; height: 15px; }
.kw-row-txt { flex: 1; min-width: 0; }
.kw-row-txt b { display: block; font-size: 12.5px; font-weight: 550; }
.kw-row-txt small { display: block; font-size: 10.5px; color: var(--kw-ink-3); margin-top: 1px; }
.kw-chev { color: var(--kw-ink-3); font-size: 16px; flex: 0 0 auto; }

/* ── 工作区绑定 ──
   这一块是插件的开关本身，视觉上要能一眼看出「绑了 / 没绑」：
   没绑时给一段说明，绑了之后列出目录路径与数据目录。 */
.kw-bind-empty {
  font-size: 11.5px; line-height: 1.7; color: var(--kw-ink-2);
  background: var(--kw-bg-2); border-radius: var(--kw-r-md);
  padding: 11px 12px; margin-bottom: 9px;
}
.kw-bind-empty b { color: var(--kw-ink); font-weight: 600; }
.kw-bind-row {
  display: flex; align-items: center; gap: 10px;
  padding: 9px 11px; border-radius: var(--kw-r-md);
  background: var(--kw-bg-2); margin-bottom: 7px;
}
/* 目录名与路径上下两行：路径用等宽字体，行高要单独给够，否则会和上一行贴住 */
.kw-bind-row .kw-row-txt b {
  font-size: 12px; line-height: 1.45;
}
.kw-bind-row .kw-row-txt small {
  margin-top: 2px; line-height: 1.45;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  font-family: var(--kw-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-size: 10px; letter-spacing: -.1px;
}
.kw-bind-tag {
  flex: 0 0 auto; font-size: 9.5px; font-weight: 650; letter-spacing: .3px;
  color: var(--kw-accent, #2f6df6); background: var(--kw-bg-3);
  border-radius: 4px; padding: 1px 5px;
}
.kw-bind-del {
  flex: 0 0 auto; width: 22px; height: 22px; border-radius: 6px;
  border: 0; background: transparent; color: var(--kw-ink-3);
  font-size: 15px; line-height: 1; cursor: pointer; transition: background .16s, color .16s;
}
.kw-bind-del:hover:not(:disabled) { background: var(--kw-bg-3); color: var(--kw-ink); }
.kw-bind-del:disabled { opacity: .45; cursor: not-allowed; }
.kw-bind-note {
  font-size: 10.5px; line-height: 1.65; color: var(--kw-ink-3);
  margin: 6px 2px 9px;
}
.kw-bind-note code {
  font-family: var(--kw-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-size: 10px; background: var(--kw-bg-2);
  padding: 1px 4px; border-radius: 3px; word-break: break-all;
}
.kw-bind-err {
  font-size: 10.5px; color: var(--kw-danger, #d93025);
  margin: 4px 2px 8px;
}
.kw-bind-add {
  display: flex; align-items: center; justify-content: center; gap: 6px;
  width: 100%; padding: 9px 12px; margin-bottom: 4px;
  border: 1px dashed var(--kw-line-2, rgba(0,0,0,.14));
  border-radius: var(--kw-r-md); background: transparent;
  color: var(--kw-ink-2); font-size: 12px; font-weight: 550;
  cursor: pointer; transition: background .16s, border-color .16s, color .16s;
}
.kw-bind-add:hover:not(:disabled) {
  background: var(--kw-bg-2); border-color: var(--kw-line-3, rgba(0,0,0,.24)); color: var(--kw-ink);
}
.kw-bind-add:disabled { opacity: .55; cursor: not-allowed; }
.kw-bind-add svg { width: 13px; height: 13px; }

/* 头像：方形图裁成圆形，不加边框，跟随尺寸 */
.kw-row-ico-avatar { background: transparent; overflow: hidden; padding: 0; }
.kw-avatar {
  width: 30px; height: 30px; display: block;
  object-fit: cover; border-radius: var(--kw-r-sm);
  background: var(--kw-bg-3);
}

.kw-subj-row {
  display: flex; align-items: center; gap: 9px;
  padding: 8px 11px; border-radius: var(--kw-r-md);
  transition: background .16s;
}
.kw-subj-row:hover { background: var(--kw-bg-2); }
.kw-swatch { width: 9px; height: 9px; border-radius: 3px; flex: 0 0 auto; }
.kw-nm { flex: 1; font-size: 12.5px; }
.kw-score {
  font-size: 11px; color: var(--kw-ink-3);
  font-variant-numeric: tabular-nums;
}
.kw-del {
  width: 22px; height: 22px; border-radius: var(--kw-r-sm); border: none;
  background: transparent; color: var(--kw-ink-3); cursor: pointer;
  font-size: 15px; line-height: 1; display: grid; place-items: center;
  transition: background .16s, color .16s;
}
.kw-del:hover { background: color-mix(in srgb, var(--kw-danger) 12%, transparent); color: var(--kw-danger); }

/* ── 引导页 ── */
.kw-guide { padding: 8px 2px; }
.kw-choice { display: flex; flex-direction: column; gap: 7px; margin: 12px 0; }
.kw-choice-item {
  padding: 11px 13px; border-radius: var(--kw-r-md);
  border: 1px solid var(--kw-line-2); background: var(--kw-bg-1);
  cursor: pointer; font-size: 12.5px;
  transition: border-color .16s, background .16s, transform .12s;
}
.kw-choice-item:hover { border-color: var(--kw-accent); transform: translateX(2px); }
.kw-sel {
  border-color: var(--kw-accent) !important;
  background: var(--kw-accent-soft) !important;
  font-weight: 550;
}
.kw-steps { display: flex; gap: 5px; margin-bottom: 16px; }
.kw-steps span {
  flex: 1; height: 3px; border-radius: 999px; background: var(--kw-line-2);
  transition: background .3s;
}
.kw-steps span.kw-done { background: var(--kw-accent); }

/* ── 提示条 ── */
.kw-callout {
  display: flex; align-items: flex-start; gap: 9px;
  padding: 10px 12px; border-radius: var(--kw-r-md);
  background: var(--kw-bg-2); border: 1px solid var(--kw-line);
  font-size: 11.5px; color: var(--kw-ink-2); line-height: 1.6;
}
.kw-k {
  font-size: 10px; font-weight: 650; color: var(--kw-accent);
  background: var(--kw-accent-soft); padding: 1.5px 7px;
  border-radius: 999px; flex: 0 0 auto; margin-top: 1px;
}
.kw-warn { color: var(--kw-warn); }

/* ── 筛选 chip ── */
.kw-chips { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 10px; }

/* ══════════ 知识库 ══════════ */

/* 顶部四格统计 */
.kw-note-stat {
  display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px;
  margin-bottom: 14px;
}
.kw-note-stat-item {
  text-align: center; padding: 9px 4px 8px;
  border-radius: var(--kw-r-md); background: var(--kw-bg-2);
  border: 1px solid var(--kw-line);
}
.kw-note-stat-item b {
  display: block; font-size: 16px; line-height: 1.2;
  font-variant-numeric: tabular-nums; font-weight: 650;
}
.kw-note-stat-item small {
  display: block; font-size: 9.5px; color: var(--kw-ink-3); margin-top: 2px;
}

/* 搜索 + 新建 */
.kw-note-toolbar { display: flex; gap: 7px; margin-bottom: 9px; }
.kw-note-search {
  flex: 1; padding: 7px 11px; font-size: 12px; font-family: inherit;
  color: var(--kw-ink); background: var(--kw-bg-2);
  border: 1px solid var(--kw-line); border-radius: var(--kw-r-sm);
  outline: none; transition: border-color .16s, box-shadow .16s;
}
.kw-note-search:focus {
  border-color: var(--kw-accent);
  box-shadow: 0 0 0 3px var(--kw-accent-soft);
}
.kw-note-add {
  width: 34px; height: 34px; flex: 0 0 auto;
  border-radius: var(--kw-r-sm); border: 1px solid var(--kw-line-2);
  background: var(--kw-bg-1); color: var(--kw-ink-2);
  cursor: pointer; display: grid; place-items: center;
  transition: background .16s, color .16s, border-color .16s;
}
.kw-note-add:hover { background: var(--kw-accent); color: #fff; border-color: var(--kw-accent); }
.kw-note-add svg { width: 16px; height: 16px; }

/* 筛选行 */
.kw-note-filters { display: flex; gap: 5px; flex-wrap: wrap; margin-bottom: 8px; }

/* 知识点卡 */
.kw-note-card {
  border: 1px solid var(--kw-line); border-radius: var(--kw-r-lg);
  background: var(--kw-bg-1); padding: 10px 12px 11px;
  margin-bottom: 8px; transition: border-color .16s, box-shadow .16s;
}
.kw-note-card:hover { border-color: var(--kw-line-2); box-shadow: var(--kw-shadow-sm); }
.kw-note-open { border-color: var(--kw-accent); box-shadow: 0 0 0 3px var(--kw-accent-soft); }
.kw-note-head {
  display: flex; align-items: center; gap: 7px;
  cursor: pointer; margin-bottom: 4px;
}
.kw-note-title {
  flex: 1; font-size: 12.5px; font-weight: 550; line-height: 1.45;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.kw-note-badge { font-size: 10px; font-weight: 600; flex: 0 0 auto; }
.kw-note-sub {
  display: flex; align-items: center; gap: 4px;
  font-size: 10.5px; color: var(--kw-ink-3); padding-left: 14px;
}
.kw-note-mistake { color: var(--kw-warn); }
.kw-note-sp { flex: 1; }
.kw-note-review { font-variant-numeric: tabular-nums; }

/* 掌握度进度条 */
.kw-note-meter {
  height: 3px; border-radius: 999px; background: var(--kw-line-2);
  overflow: hidden; margin-top: 8px;
}
.kw-note-meter span {
  display: block; height: 100%; border-radius: 999px;
  transition: width .45s cubic-bezier(.4,0,.2,1);
}

/* 展开详情 */
.kw-note-detail { margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--kw-line); }
.kw-note-block { margin-bottom: 9px; }
.kw-note-block-h {
  font-size: 10px; font-weight: 650; color: var(--kw-ink-3);
  letter-spacing: .3px; margin-bottom: 4px;
}
.kw-note-block-b {
  font-size: 11.5px; color: var(--kw-ink-2); line-height: 1.65;
  white-space: pre-wrap; word-break: break-word;
}
.kw-note-pitfall .kw-note-block-b {
  padding: 8px 10px; border-radius: var(--kw-r-sm);
  background: color-mix(in srgb, var(--kw-warn) 9%, transparent);
  border-left: 2px solid var(--kw-warn);
}
.kw-note-tags { display: flex; gap: 5px; flex-wrap: wrap; margin-bottom: 9px; }
.kw-note-tag {
  font-size: 10px; padding: 1.5px 7px; border-radius: 999px;
  background: var(--kw-accent-soft); color: var(--kw-accent);
}
.kw-note-links { margin-bottom: 9px; }
.kw-note-link {
  font-size: 11px; color: var(--kw-ink-2); line-height: 1.55;
  padding: 5px 9px; border-radius: var(--kw-r-sm);
  background: var(--kw-bg-2); margin-top: 4px;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.kw-note-actions { display: flex; gap: 5px; flex-wrap: wrap; margin-top: 10px; }
.kw-note-btn {
  padding: 4px 10px; font-size: 10.5px; font-family: inherit;
  border-radius: 999px; border: 1px solid var(--kw-line-2);
  background: var(--kw-bg-1); color: var(--kw-ink-2);
  cursor: pointer; transition: background .16s, color .16s, border-color .16s;
}
.kw-note-btn:hover { background: var(--kw-bg-2); color: var(--kw-ink); border-color: var(--kw-ink-3); }
.kw-note-del:hover {
  background: color-mix(in srgb, var(--kw-danger) 12%, transparent);
  color: var(--kw-danger); border-color: var(--kw-danger);
}

/* ══════════ Markdown 正文（与 DSH 聊天同源渲染）══════════ */

/* DSH 的 MarkdownText 自带完整排版，这里只把它约束在卡片内、略缩小一号 */
.kw-md {
  font-size: 12px;
  line-height: 1.68;
  color: var(--kw-ink-2);
  word-break: break-word;
}

/* ── 收紧 MarkdownText 的间距 ──
 *
 * 它自带的排版是给「聊天正文」用的，间距很大：
 *   h1/h2/h3  margin: 32px 0 16px
 *   p / ul    margin: 16px 0
 *   hr        margin: 32px 0
 * 放进知识库这种窄卡片里，空得离谱。
 *
 * 两个难点：
 * 1. 它的类名是 CSS Module，编译后带哈希（如 markdown_xxxx），
 *    直接写 .kw-md h2 优先级不够，会被盖掉。
 * 2. 所以用 :where() 降权 + 提高特异性，必要时 !important。
 *
 * 统一按「原值的约一半」收紧。
 */

/* 去掉首尾块的外边距，避免卡片上下多出空白 */
.kw-md > :where(div, section):first-child > :first-child { margin-top: 0 !important; }
.kw-md > :where(div, section):last-child > :last-child { margin-bottom: 0 !important; }

/* 标题：32/16 → 14/6（缩一半还多，标题间不需要那么空） */
.kw-md :where(h1, h2, h3) { margin: 14px 0 6px !important; line-height: 1.4 !important; }
.kw-md :where(h4, h5, h6) { margin: 10px 0 5px !important; line-height: 1.4 !important; }
.kw-md :where(h1, h2, h3, h4, h5, h6) {
  color: var(--kw-ink) !important;
  font-weight: 650 !important;
}
.kw-md h1 { font-size: 15px !important; }
.kw-md h2 { font-size: 14px !important; }
.kw-md h3 { font-size: 13px !important; }
.kw-md :where(h4, h5, h6) { font-size: 12.5px !important; }

/* 段落：16 → 7 */
.kw-md p { margin: 7px 0 !important; }

/* 列表：16 → 7；列表项之间 6 → 3 */
.kw-md :where(ul, ol) { margin: 7px 0 !important; padding-left: 18px !important; }
.kw-md li:not(:first-child) { margin-top: 3px !important; }
.kw-md li > :where(ul, ol) { margin-top: 2px !important; }
.kw-md li::marker { line-height: inherit !important; }
.kw-md li > p { margin: 4px 0 !important; }
.kw-md li > :first-child { margin-top: 0 !important; }
.kw-md li > :last-child { margin-bottom: 0 !important; }

/* 代码块：16 → 7 */
.kw-md pre {
  margin: 7px 0 !important;
  padding: 8px 10px !important;
  border-radius: var(--kw-r-sm);
  background: var(--kw-bg-2) !important;
  border: 1px solid var(--kw-line);
  overflow-x: auto;
  font-size: 11.5px !important;
  line-height: 1.55 !important;
}
.kw-md pre code {
  padding: 0 !important;
  background: transparent !important;
  border: none !important;
  font-size: inherit !important;
  line-height: inherit !important;
}

/* 引用：16 → 7 */
.kw-md blockquote {
  margin: 7px 0 !important;
  padding-left: 11px !important;
  border-left: 2px solid var(--kw-line-2) !important;
  color: var(--kw-ink-3) !important;
}

/* 分隔线：32 → 12 */
.kw-md hr {
  border: none !important;
  border-top: 1px solid var(--kw-line) !important;
  margin: 12px 0 !important;
  height: 0 !important;
}

/* 行内代码 */
.kw-md :not(pre) > code {
  font-family: var(--dsw-font-mono, ui-monospace, "SF Mono", Consolas, monospace);
  font-size: .92em !important;
  padding: .1em .38em !important;
  border-radius: 4px !important;
  background: var(--kw-bg-3) !important;
  border: none !important;
  color: var(--kw-ink) !important;
}

/* 表格：8 → 7，内边距也收一点 */
.kw-md table {
  width: 100%;
  border-collapse: collapse;
  margin: 7px 0 !important;
  font-size: 11.5px !important;
  display: block;
  overflow-x: auto;
}
.kw-md th, .kw-md td {
  border: 1px solid var(--kw-line-2) !important;
  padding: 4px 8px !important;
  text-align: left;
}
.kw-md th { background: var(--kw-bg-2) !important; font-weight: 600 !important; color: var(--kw-ink) !important; }

.kw-md img { max-width: 100% !important; border-radius: var(--kw-r-sm); }

/* genUI 围栏渲染出来的块：给它一圈淡淡的边界，和正文区分开 */
.kw-genui {
  margin: 10px 0;
  padding: 10px;
  border-radius: var(--kw-r-md);
  background: var(--kw-bg-2);
  border: 1px solid var(--kw-line);
}
.kw-genui > *:first-child { margin-top: 0; }
.kw-genui > *:last-child { margin-bottom: 0; }

/* 降级：MarkdownText 不可用时 */
.kw-md-fallback { white-space: pre-wrap; font-size: 12px; line-height: 1.65; }
.kw-md-blank { height: .55em; }

/* 降级：围栏 JSON 坏了或 genui 没装时，原样展示 */
.kw-md-code {
  margin: 8px 0; padding: 9px 11px; border-radius: var(--kw-r-sm);
  background: var(--kw-bg-2); border: 1px solid var(--kw-line);
  font-family: var(--dsw-font-mono, ui-monospace, Consolas, monospace);
  font-size: 11px; line-height: 1.6; color: var(--kw-ink-2);
  overflow-x: auto; white-space: pre;
}

/* 表单里的实时预览 */
.kw-preview {
  margin-top: 7px; padding: 9px 11px;
  border-radius: var(--kw-r-sm);
  background: var(--kw-bg-2); border: 1px dashed var(--kw-line-2);
}
.kw-preview-h {
  font-size: 9.5px; font-weight: 650; color: var(--kw-ink-3);
  letter-spacing: .3px; margin-bottom: 5px;
}
.kw-preview-b { max-height: 220px; overflow-y: auto; }

/* 字段标签右侧的小提示 */
.kw-field-hint {
  font-weight: 400; color: var(--kw-ink-3); margin-left: 6px; font-size: 10px;
}
`

export default PANEL_CSS
