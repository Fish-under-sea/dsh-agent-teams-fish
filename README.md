<div align="center">

<img src="icon.png" alt="dsh-agent-teams-fish" width="88">

# @fish-under-sea/dsh-agent-teams-fish

<p><a href="README.md"><b>简体中文</b></a> · <a href="README.en.md">English</a></p>

<p>
  <img alt="Status" src="https://img.shields.io/badge/Status-Maintained%20%7C%20%E5%B8%B8%E8%A7%84%E7%BB%B4%E6%8A%A4-1f6feb?style=flat-square">
  <a href="https://www.npmjs.com/package/@fish-under-sea/dsh-agent-teams-fish"><img alt="npm" src="https://img.shields.io/npm/v/%40fish-under-sea%2Fdsh-agent-teams-fish?label=npm&color=4f8cff&style=flat-square"></a>
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/badge/License-MIT-2ea44f?style=flat-square"></a>
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-ESM-3178c6?style=flat-square">
  <img alt="Node" src="https://img.shields.io/badge/Node-%3E%3D24.9-339933?style=flat-square">
</p>

<p><b>5.0.0 · 适配 DSH 0.4.0-rc.1（基于上游 MIT v0.1.34）· AgentTeams 多智能体团队协作插件，内置十八厂商头像与品牌徽标。</b></p>

</div>

> [!NOTE]
> **维护状态：常规维护（Maintained）** — 本项目持续跟进上游适配与关键功能完善；自 2.3.0 起并入 [Fish-under-sea/dsh-fish](https://github.com/Fish-under-sea/dsh-fish) 聚合仓库统一版本发布，并与专属仓库 [Fish-under-sea/dsh-agent-teams-fish](https://github.com/Fish-under-sea/dsh-agent-teams-fish) 保持同步。核心主力项目请见 [Fish-under-sea 主页](https://github.com/Fish-under-sea)。

## ✨ 核心功能

- **先规划后审批**：自然语言组队、成员编排、任务依赖 DAG、持久信箱通信与进度监测。
- **全局控制台与运行控制**：跨工作区 TeamConsole（实时快照与归档只读浏览）、运行中暂停/恢复、成员与队长热切换模型、直发消息、任务重派、单成员压缩及团队归档，并在 MemberInspector 展示原生上下文压力与 token 遥测。
- **持久协作与路由策略**：持久成员、失败处理、重派能力凭据、冷恢复及宿主模型白名单约束。
- **可选质量门**：需求、实现、验证、审查、修复及集成，审查判定与工作区产物字节绑定。
- **Fish 厂商美术**：十八厂商识别、厂商与岗位头像、高清点击预览、自定义 `artworkDir`、商标徽标及队长模型路由头像；缺图按「厂商+岗位 → 厂商 → 岗位」降级（不代表每个厂商都有全部岗位图）。
- **「启用AgentTeam」开关接管**：接管模型与推理菜单中的官方团队开关；开启后本会话提供 Fish `agent_teams_*` 工具与队长协议，bundle 层停用官方 `tool-agent-team` 与 `ui-agent-team` 行避免冲突；关闭则本会话不启用。

## 🚀 安装与兼容

```sh
# 聚合安装（推荐，含全部成员）
dsh plugin --profile <profile> add @fish-under-sea/dsh-fish@5.0.0

# 或单独安装本成员
dsh plugin --profile <profile> add @fish-under-sea/dsh-agent-teams-fish@5.0.0
```

聚合包已包含本成员，不要重复挂载。安装后重启 DSH；桌面端无 CLI 时请在插件管理器添加同名包。

- **Node.js 要求**：`^24.22.3 || >=26.13.1`
- **推荐宿主**：`0.4.0-rc.1`（兼容 `>=0.4.0-rc.1 <0.5.0-0`，拒绝 `0.5.0-alpha.1` 等下一主线预发布；旧宿主版本请按兼容表选择对应历史发布版本）
- **权威兼容表**：精确支持列表以 [compatibility.json](compatibility.json) 为唯一事实源，不以桌面应用版本推断核心版本。

## 📖 迁移与配置

- **Scoped 包名迁移**：旧 npm 名 `dsh-agent-teams-fish` 改为 `@fish-under-sea/dsh-agent-teams-fish`。请同步更新直接依赖、bundle 名与覆盖行的 `name`，保留 `id: agent-teams`，切勿同时加载两个来源。
- **目录与默认值**：状态目录默认工作区 `.agent-teams`，`memberProvider` 默认 `spawn`，自定义 `artworkDir` 使用本机路径。配置字段与团队数据格式不因改名或并入聚合仓库而改变。
- **安全与边界**：先安全备份再迁移；成员消耗真实模型额度；工具策略由部署方声明，不可通过改名绕过；插件不会自动修复损坏日志、删除历史事件或重发中断任务，旧会话损坏应独立诊断。

## 🛠️ 开发与验证

构建产物 `lib/` 已随源码提交，发布不依赖本地构建；`src/` 与构建配置完整保留，可随时在聚合仓库或专属仓库按需重建与检查：

```sh
pnpm install --frozen-lockfile
pnpm --filter @fish-under-sea/dsh-agent-teams-fish typecheck
pnpm --filter @fish-under-sea/dsh-agent-teams-fish build
pnpm --filter @fish-under-sea/dsh-agent-teams-fish verify
```

诊断器 `dsh-agent-teams-doctor` 只检查清单与依赖闭包，不证明运行行为或识别当前进程；真实宿主验收与 UI 检查需另行执行。

## 🤝 来源、发布记录与许可

基于 [NanmiCoder/dsh-agent-teams](https://github.com/NanmiCoder/dsh-agent-teams)（原作者 Relakkes / 程序员阿江，MIT）。完整保留上游 README、NOTICE 与历史发布说明。本版源码基线已同步至上游 tag **v0.1.34**，与聚合包 `dsh-fish` 统一版本号演进。

- [5.0.0](release-notes/v5.0.0.md)
- [4.0.0](release-notes/v4.0.0.md)
- [2.0.0](release-notes/v2.0.0.md)
- [1.1.0](release-notes/v1.1.0.md)
- [1.0.2](release-notes/v1.0.2.md)
- [1.0.1](release-notes/v1.0.1.md)
- [1.0.0](release-notes/v1.0.0.md)
- [历史记录](https://github.com/Fish-under-sea/dsh-fish/tree/main/packages/dsh-agent-teams-fish/release-notes)
- [NOTICE](NOTICE.md) · [LICENSE](LICENSE)
