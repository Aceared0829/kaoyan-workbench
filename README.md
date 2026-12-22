# kaoyan-workbench

考研工作台：跑在 DeepSeek Harness 侧边栏里的学习记录工具。错题本 + 今日进度 + 复习提醒，数据存成本地纯文本。

## 为什么是纯文本

| 好处 | 说明 |
|---|---|
| 插件坏了数据不丢 | 换个插件、不用插件，数据照样能看能改 |
| AI 能直接操作 | 在聊天里说「记一道错题」，AI 调工具写进文件 |
| 可以进 Git | 学习记录可追溯、可回滚 |
| 迁移零成本 | 面板只是一个视图 |
| 别人也能用 | 换个数据目录就是一个新使用者 |

**绝对不存** localStorage / IndexedDB / 私有数据库。

## 目录结构

```
<工作区>/.kaoyan/
├── config.json          # 配置：届数、考试日期、科目、章节、复习间隔
├── mistakes/*.md        # 错题，一题一文件
├── sessions/YYYY-MM.jsonl  # 答题记录，追加写
├── logs/                # 运行日志
└── meta.json            # 数据格式版本
```

## 为什么默认 22408 但不写死

首次运行会引导选届数和科目组合，之后在**面板内的设置页**随时改：

- 届数：26 / 27 / 28 / 29 / 30 或自定义，驱动倒计时与阶段判定
- 科目：可增删改，每科自带名称、代码、满分、颜色、两级章节树
- 章节：放配置里而不是代码里，换参考书只改配置

换学校、换专业、换届数都不用改代码。

## 配色

全部使用 DSH 的设计令牌 `--dsw-alias-*`：

| 令牌 | 用途 |
|---|---|
| `--dsw-alias-bg-base` / `bg-layer-1..3` | 背景层级 |
| `--dsw-alias-label-primary/secondary/tertiary` | 文字层级 |
| `--dsw-alias-border-l1/l2` | 边框 |
| `--dsw-alias-state-business-primary` | 强调色 |
| `--dsw-radius-sm/md` | 圆角 |

**结果是**：明暗主题自动跟随 DSH，不需要写两套色，也不会出现"白得刺眼"的独立面板。

## 架构

```
数据层（纯文本）
    ↓
core/（TS，零 UI 依赖，可独立测试，覆盖率要求）
    ↓
CLI / DSH 工具（给 AI 用）
    ↓
client/（React + DSH sidebar slot）
```

**红线**：`src/core/` 不得 import React、任何 DSH 包或 `node:fs`。
文件访问通过注入的 `FileAdapter`，测试用 `MemoryFs`。

## 安装到 DSH

```bash
git clone https://github.com/Aceared0829/kaoyan-workbench.git
cd kaoyan-workbench
pnpm install
pnpm build        # 生成 lib/（host 入口 + client bundle）
```

然后在 DSH profile 里挂上它，三处缺一不可：

1. `profiles/<name>/package.json` 的 `dependencies` 加 `"kaoyan-workbench": "link:<绝对路径>"`
2. profile `package.json` 的 `dsh.profile.bundles` 里加上包名
3. profile `cordis.patch.yml` 顶层加 `- id: kaoyan-workbench`

细节和踩坑记录见 [DEV-LOCATION.md](DEV-LOCATION.md)。

## 开发

```bash
pnpm install
pnpm test          # 100 个单元测试
pnpm typecheck     # tsc --noEmit
pnpm build         # host + client
node ./preview-out/preview/build.js   # 生成 preview/panel.html
```

一键验收：`node scripts/verify.mjs`（测试、类型检查、构建、host 冒烟、产物齐全共 10 项）。

预览：先 `tsc -p tsconfig.preview.json`，再用 node 跑 `preview-out/preview/build.js`，产出 `preview/panel.html`（五屏静态快照，可切明暗）。

## 热更新

- 插件跑在 client 侧，改代码不需要重启 DSH 主进程
- 数据在独立的 `.kaoyan/` 目录，插件崩溃最多面板白屏，主界面不受影响
- skill 打包在 `skills/` 内，不污染全局 skills 目录

## 路线图

| 期 | 内容 | 状态 |
|---|---|---|
| P0 | 核心库 + 配置 + 引导 + 录错题 + 今日视图 + 面板设置 | 核心库 ✅ / UI ✅ / 打包待做 |
| P1 | 答题记录、错题筛选、复习提醒、英语卡片、全部 AI 工具 | 部分（答题记录 read 已就绪） |
| P2 | 知识库检索、热力日历、章节雷达、导出备份 | 未开始 |

## 许可

项目自有内容采用 [MITNC-1.0](LICENSE)。此前版本已授予的许可继续按当时的条款适用。

## powered by dsh

[![](https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white)](https://github.com/deepseek-ai/deepseek-harness)
