<div align="center">

# @fish-under-sea/dsh-agent-teams-fish

<p><a href="README.md"><b>简体中文</b></a> · <a href="README.en.md">English</a></p>

<p>
  <img alt="Status" src="https://img.shields.io/badge/Status-Maintained%20%7C%20%E5%B8%B8%E8%A7%84%E7%BB%B4%E6%8A%A4-1f6feb?style=flat-square">
  <a href="https://www.npmjs.com/package/@fish-under-sea/dsh-agent-teams-fish"><img alt="npm" src="https://img.shields.io/npm/v/%40fish-under-sea%2Fdsh-agent-teams-fish?label=npm&color=4f8cff&style=flat-square"></a>
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/badge/License-MIT-2ea44f?style=flat-square"></a>
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-ESM-3178c6?style=flat-square">
  <img alt="Node" src="https://img.shields.io/badge/Node-%3E%3D24.9-339933?style=flat-square">
</p>

<p><b>1.1.0 · 同步上游 v0.1.29 · AgentTeams 多智能体团队协作插件，内置多厂商岗位头像与徽标。</b></p>

</div>

> [!NOTE]
> **维护状态：常规维护（Maintained）** — 本项目持续跟进上游适配与关键功能完善。核心主力项目请见 [Fish-under-sea 主页](https://github.com/Fish-under-sea)。

## ✨ 核心功能

- **先规划后审批**：自然语言组队、成员编排、任务依赖 DAG、信箱通信与右侧栏树状进度监测。
- **持久协作与路由**：持久成员、失败处理、重派能力凭据、停机与恢复，严格遵守宿主路由与模型白名单。
- **可选质量门**：覆盖需求、实现、验证、审查、修复及集成，审查结论与产物绑定。
- **Fish 厂商美术**：十八厂商识别、厂商与岗位头像、自定义 `artworkDir`、厂商商标徽标及队长模型路由头像；缺图按「厂商+岗位 → 厂商 → 岗位」优雅降级。
- **预设型宿主适配**：新宿主预设型成员组合在子上下文安装人设与工具限制；缺失或损坏的限制在派发前拒绝。

## 🚀 安装与兼容

```sh
dsh plugin --profile <profile> add @fish-under-sea/dsh-agent-teams-fish@1.1.0
```

也由聚合包 `@fish-under-sea/dsh-fish` 提供，请勿重复挂载。安装后重启 DSH。

- **Node 要求**：`>=24.9`
- **推荐宿主**：`0.2.2-rc.1`（`0.2.1-rc.2`、`0.2.1-alpha.2` 等旧版本仍在支持列表内）
- **权威兼容表**：精确支持列表以 [compatibility.json](compatibility.json) 为唯一事实源，不以桌面应用版本推断核心版本。

## 📖 迁移与配置

- **Scoped 包名迁移**：旧 npm 名 `dsh-agent-teams-fish` 已迁移至 `@fish-under-sea/dsh-agent-teams-fish`。请同步更新直接依赖、bundle 名与覆盖行的 `name`，保留 `id: agent-teams`，切勿同时加载两个来源。
- **目录与默认值**：状态目录默认工作区 `.agent-teams`，`memberProvider` 默认 `spawn`，自定义 `artworkDir` 使用本机路径。配置字段与团队数据格式不因包名整理改变。
- **安全与边界**：先安全备份再迁移；成员消耗真实模型额度；工具策略由部署方声明，不可通过改名绕过；插件不会自动修复损坏日志、删除历史事件或重发中断任务，旧会话损坏需独立诊断。

## 🛠️ 开发与验证

以下命令按需手动执行（GitHub 验证仅保留手动触发；标签发布直接使用已提交构建产物并跳过已存在版本；本地 `prepublishOnly` 钩子已移除）：

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm build
pnpm verify
```

诊断器 `dsh-agent-teams-doctor` 只检查清单和依赖闭包，不证明运行行为或识别当前进程；真实宿主验收与 UI 检查需另行执行。

## 🤝 来源、发布记录与许可

基于 [NanmiCoder/dsh-agent-teams](https://github.com/NanmiCoder/dsh-agent-teams)（原作者 Relakkes / 程序员阿江，MIT）。保留上游 README、NOTICE 与历史发布说明。1.1.0 统一包名与版本，源码基线已同步上游 tag v0.1.29（commit `369c278`）。

- [1.1.0](release-notes/v1.1.0.md)
- [1.0.2](release-notes/v1.0.2.md)
- [1.0.1](release-notes/v1.0.1.md)
- [1.0.0](release-notes/v1.0.0.md)
- [历史记录](https://github.com/Fish-under-sea/dsh-agent-teams-fish/tree/main/release-notes)
- [NOTICE](NOTICE.md) · [LICENSE](LICENSE)
