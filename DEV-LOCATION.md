# 开发位置：为什么要和 DSH profile 分盘

> 插件源码在本仓库（默认检出到 `C:\DSH-Plugins\kaoyan-workbench`）。
> profile 在 `D:\DSH-Home\profiles\desktop`，但应用从 `C:\Users\<你>\.dsh`（junction）启动。

---

## 为什么插件要放在 C 盘

pnpm 装 `link:` 依赖时，写进锁文件的 `version` 随插件与 profile 的相对位置而变：

| 情况 | 写进锁文件的 version | 结果 |
|---|---|---|
| 插件与 profile 同盘 | 相对路径 `..\..\..\..\xxx` | 走 D 盘能解，走 C 盘（junction）悬空 → **插件显示「异常」** |
| 插件在 C 盘、profile 在 D 盘 | **绝对路径** | 两条路都能解 → 正常 |

放到 C 盘后链接变成绝对路径，问题解决。换用户名或换盘符时，`profiles/<name>/package.json` 里的 `link:` 值要跟着改成新的绝对路径。

---

## 三个必须同时满足的条件

| 条件 | 位置 | 说明 |
|---|---|---|
| 1. 依赖在 pnpm 依赖树里 | `profiles/<name>/package.json` 的 `dependencies`，用 `link:` 协议 | 手工建 junction 不够，pnpm 不认 |
| 2. 包在 bundles 列表里 | profile `package.json` 的 `dsh.profile.bundles` | 纳入打包 |
| 3. 有顶层 patch entry | profile `cordis.patch.yml` 顶层 `- id: kaoyan-workbench` | **这才是真正挂载**，缺它 apply 不执行 |

**三个缺一不可。** 之前只做了 2 和 3，漏了 1，所以一直「异常」。

---

## 开发流程

```bash
cd <本仓库检出目录>

pnpm install       # 首次
pnpm test          # 单元测试
pnpm typecheck     # 类型检查

# 改 UI / 面板逻辑
node scripts/build-client.mjs
# → 刷新 DSH 页面即生效，不用重启

# 改 host（路由、AI 工具）
node ./node_modules/typescript/bin/tsc -p tsconfig.json
# → 需要重启 DSH
```

## 验收

```bash
node scripts/verify.mjs          # 全流程：测试 + 类型检查 + 构建 + 冒烟 + 产物检查
node scripts/smoke-client.mjs    # 模拟 DSH 加载 client bundle
node scripts/smoke-host.mjs      # host 端到端
node scripts/check-binding.mjs   # 实机检查绑定解析（需 KAOYAN_CONTROL_DIR 或默认 profile 路径存在）
```

---

## 已修复的问题

1. **host 无 patch entry** → 补顶层 entry（bundles 只负责打包，patch 才挂载）
2. **client slot 名错** → `sidebarRightTabs.register` + `slots.inject('sidebar.right.pane.tab')`
3. **exports 路径错** → `./lib/client.js`（不是 `lib/client/index.js`）
4. **link 协议错** → `file:` 改 `link:`，且插件放 C 盘避免相对路径悬空
5. **缺 Config schema** → 导出 `Config`，并对 apply 整体 try/catch、工具注册多签名兼容
