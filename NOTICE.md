# 来源与署名（NOTICE）

本包是 **dsh-agent-teams** 插件的**补充版（fork）**，**不是原创项目**。自 2.0.0 起作为 [Fish-under-sea/dsh-fish](https://github.com/Fish-under-sea/dsh-fish) 聚合仓库的工作区成员 `packages/dsh-agent-teams-fish` 维护与发布。

## 原始项目

| 项目 | 内容 |
|------|------|
| 插件名 | **dsh-agent-teams** —— 把一次 DeepSeek Harness 会话变成可协作的多智能体团队 |
| 原作者 | **程序员阿江（Relakkes）** |
| GitHub | [@NanmiCoder](https://github.com/NanmiCoder) |
| 邮箱 | relakkes@gmail.com |
| 原仓库 | <https://github.com/NanmiCoder/dsh-agent-teams> |
| npm 包名 | `@nanmicoder/dsh-agent-teams` |
| 许可证 | **MIT** |
| 本版基线 | 上游 tag **v0.1.34**（前序基线 `v0.1.29` / `v0.1.31` / `v0.1.33`） |

## 本版（dsh-agent-teams-fish）做了什么

只做**增量补充**，未改动上游的团队协作逻辑（花名册、任务 DAG、调度、质量门、信箱、面板主体交互）：

1. **自定义美术目录** —— 新增 `artworkDir` 配置项与文件查找链（`src/artwork-source.ts`〔新增〕、`src/index.ts`）
2. **厂商头像命名空间** —— `member-<vendor>-<role>-v2.png`，识别不出厂商时回落到岗位通用图
3. **厂商识别** —— 从成员的 `provider + model` 路由推断厂商
4. **厂商商标徽标** —— 头像右下角徽标换成 `brand-<vendor>.svg`，缺失时回落活动状态图
5. **点击放大预览** —— 320px 大图，Esc / 点背景关闭
6. **队长头像跟随路由**（2026-10-10 修）—— 原实现把队长图写死成 `team-lead-deepseek-v2.png`，队长换成 qwen / claude / glm 时仍请求 deepseek 那张，随包的另外 9 张队长图永远不可达。现改为建队时把队长的 `provider`/`model` 写进 `team.json`（`captainProvider` / `captainModel`），面板按与成员同一套厂商识别请求 `team-lead-<vendor>-v2.png`；识别不出厂商时回落 `team-lead-v2.png`，并继续改请求全新 URL 规避浏览器缓存
7. **缓存策略收紧** —— 配置了 `artworkDir` 时美术资源一律 `no-store`
8. **路由链单测** —— `scripts/custom-artwork.test.mjs`〔新增〕20 条
9. **厂商素材随包分发**（0.3.1）—— 108 张厂商素材进 `assets/agent-teams/`，附导入脚本 `scripts/import-vendor-artwork.mjs`；`pnpm verify` 新增厂商整套与尺寸门禁
10. **第二轮厂商素材**（2026-10-08）—— 厂商命名空间 9 → 15，厂商素材 108 → 265 张；`audio` / `video` 两个此前只登记、未出图的岗位桶补齐（10 个厂商）；`member-<vendor>-v2.png` 与高清立绘全套换成新的 15 张全身立绘。素材分两档：10 个厂商有「厂商 × 岗位」全套，`meta` / `mistral` / `rwkv` / `seed` / `ernie` 只有通用图与立绘
11. **高清预览族**（2026-10-08，同一轮）—— 点开的小图/大图拆成两份：列表仍是 256×256 PNG，点击放大改用**去背后的原分辨率**画面（岗位/队长 1024×1024、厂商立绘长边 ≤2048），编成 WebP（质量 92、带 alpha）。宿主端为 `member-` / `team-lead-` 族加了按扩展名探测，所以客户端请求的 `.png` 名字能命中随包的 `.webp`；原先 512×512 的 PNG 立绘被高清 WebP 取代

## 2.0.0：并入 dsh-fish 聚合仓库

- 源码、构建产物（`lib/`）、美术素材、脚本与技能整体并入 `packages/dsh-agent-teams-fish`，成为与其它成员同等的工作区子包；包名保持 `@fish-under-sea/dsh-agent-teams-fish`，版本随聚合统一为 **2.0.0**。上游基线仍是 v0.1.29（commit `369c278`），本轮不同步新的上游代码。
- `repository` / `homepage` / `bugs` 指向聚合仓库；新增聚合图标 `icon.png` 与插件清单元数据 `locale/zh.json`、`locale/en.json`（meta.title / meta.description）。
- `scripts/git-artifacts.mjs` 的构建门禁容忍包级 `pnpm-lock.yaml` 缺失（聚合仓库的锁文件在根目录）；`pnpm-workspace.yaml` 保留为 `scripts/compatibility.mjs` 与 doctor 的兼容性策略清单。团队协作逻辑未改动。

## 原作者的权利

- 插件全部功能与代码的著作权归**原作者**所有。
- 本包**完整保留**上游 `LICENSE` 原文与版权声明，未做任何修改。
- 上游原始 README 完整保留为 [`README.original.md`](README.original.md) 与 [`README_ZH.original.md`](README_ZH.original.md)，未做任何修改。
- 上游 `CONTRIBUTING.md` 不随聚合分发；开发流程以聚合仓库为准。
- 本版新增代码同样以 **MIT** 发布；再分发时请保留本文件与上游署名。
- `package.json` 只改身份字段：包名为本版的 **`@fish-under-sea/dsh-agent-teams-fish`**（上游包名 `@nanmicoder/dsh-agent-teams` 属原作者，本版无法沿用），`repository` / `homepage` / `bugs` 指向聚合仓库 dsh-fish；**版本 `2.0.0` 随聚合统一，`author`、`license` 的署名关系保持上游不变**。
- 包名牵动三处必须同步，否则插件加载失败：`package.json` 的 `name`、`cordis.patch.yml` 的插件行 `name`、客户端包 `lib/client.js` 的注册 `id`（不一致会报 `loaded without registering`）。

## 美术素材与商标

- **0.3.1 起本仓库随包分发美术素材**：`assets/agent-teams/` 含厂商素材（岗位头像 + 点击放大的高清图 + 厂商通用头像/立绘 + 队长头像/高清 + 商标 SVG）。2026-10-08 第二轮后共 **265 张厂商素材 / 约 28.6 MB**（100 张岗位头像 PNG + 100 张岗位高清 WebP + 15 张厂商通用 PNG + 15 张厂商立绘高清 WebP + 10 张队长头像 PNG + 10 张队长高清 WebP + 15 个商标 SVG），加上上游自带的 15 张内置素材，共 **280 个文件**。
- 角色图是各家角色的 **AI 二次创作**；商标 SVG 是在 simple-icons（`minimax` / `meta` / `mistralai`）与 LobeHub icons（`rwkv` / `bytedance` / `wenxin`）等图标集的单色 path 上按各厂商品牌色着色的**各厂商商标**。两者**版权均归各厂商所有**，随包分发**仅供个人学习与本地使用**。
- 若你**商用或再分发**（包括把本包再发布到公共 registry、镜像站、或打包进商业产品），请自行评估并取得相应授权 —— 本仓库不代为授权。
- 想整套换画风仍可用 `artworkDir` 目录覆盖随包素材，命名与降级规则见 [`README.md`](README.md) 与 `src/artwork-source.ts`。

## 3.1.0：追平上游 v0.1.33 与 DSH 0.2.2-rc.5

- 合入上游 `v0.1.32`–`v0.1.33` 新增的跨工作区全局控制台（`TeamConsole`）、运行态控制面（`runtime-control` / `RuntimeControls`）、成员详情与原生 DSH `telemetry` 投影（`MemberInspector` / `telemetry.ts`）、双模型 Web 路由鉴权及 Porcelain Mist Glass 样式体系。
- 保留全部 Fish 定制层（18 厂商美术、`artworkDir`、高清预览与队长路由跟随、「启用AgentTeam」开关接管、`subagentModelSelectionPolicy` 校验），并与专属仓库 [Fish-under-sea/dsh-agent-teams-fish](https://github.com/Fish-under-sea/dsh-agent-teams-fish) 保持同步。

## 4.0.0：追平上游 v0.1.34 与适配 DSH 0.3.0-rc.2

- 追平上游 `v0.1.34`：`tsdown.config.ts` 改用 `meta().stylesheets` 交付隔离样式（保留旧宿主 `installLegacyStyles` 降级），以 `TeamSessionPanel` 替代左侧「团队」入口与输入区按钮，为头像与进度环补充显式尺寸，修复新版 `spawn`/`fork` 成员启动。
- 适配 `0.3.0-rc.2` 工具与槽位契约：通过 `@deepseek-ai/dsh-tools/pipeline` 的 `AgentToolRegistry` + `ctx.tools.include()` 实现「启用AgentTeam」按会话动态显隐，`registerTool` 同时声明 `environment` 与 `host: 'independent'`，复用官方 `ModelMenuOptions` 类型。

## 5.0.0：适配 DSH 0.4.0-rc.1（保持 MIT v0.1.34 上游基线）

- 新增 `src/workspace-roots.ts` 适配 DSH 0.4 工作区多目录环境（`workspaceRegistry.environments`）并保留旧宿主 `workspace.path` 兜底，修复 `/plugins/dsh-agent-teams/state` 与冷恢复控制路由。
- 成员模型回退适配 `agent/request-finish`（兼容旧 `agent/request-error` 并加防重入守卫）、`installModelSelection` 参量自适应与 `BrowserRequestGate` 503 码；`MessageSourceMap` 声明迁移至 `@deepseek-ai/dsh-llm/types`；「启用AgentTeam」开关同步写入 `agent-team.defaultEnabled` 沿用至新会话。
- 上游 `NanmiCoder/dsh-agent-teams` 在 `v0.1.34` 之后未有功能代码更新（仅许可证变更提交），本版保持 MIT `v0.1.34` 基线并独立完成 DSH `0.4.0-rc.1` 适配。