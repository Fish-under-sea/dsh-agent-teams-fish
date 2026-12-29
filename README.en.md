<div align="center">

<img src="icon.png" alt="dsh-agent-teams-fish" width="88">

# @fish-under-sea/dsh-agent-teams-fish

<p><a href="README.md">简体中文</a> · <a href="README.en.md"><b>English</b></a></p>

<p>
  <img alt="Status" src="https://img.shields.io/badge/Status-Maintained%20%7C%20%E5%B8%B8%E8%A7%84%E7%BB%B4%E6%8A%A4-1f6feb?style=flat-square">
  <a href="https://www.npmjs.com/package/@fish-under-sea/dsh-agent-teams-fish"><img alt="npm" src="https://img.shields.io/npm/v/%40fish-under-sea%2Fdsh-agent-teams-fish?label=npm&color=4f8cff&style=flat-square"></a>
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/badge/License-MIT-2ea44f?style=flat-square"></a>
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-ESM-3178c6?style=flat-square">
  <img alt="Node" src="https://img.shields.io/badge/Node-%3E%3D24.9-339933?style=flat-square">
</p>

<p><b>5.0.0 · Adapted for DSH 0.4.0-rc.1 (based on upstream MIT v0.1.34) · Durable multi-agent teams plugin for DeepSeek Harness with Fish vendor artwork.</b></p>

</div>

> [!NOTE]
> **Maintenance Status: Maintained** — Actively maintained for upstream compatibility and key improvements. Since 2.3.0 this package is versioned and released inside the [Fish-under-sea/dsh-fish](https://github.com/Fish-under-sea/dsh-fish) bundle repository and kept in sync with the dedicated [Fish-under-sea/dsh-agent-teams-fish](https://github.com/Fish-under-sea/dsh-agent-teams-fish) repository. Visit [Fish-under-sea](https://github.com/Fish-under-sea) for flagship projects.

## ✨ Features

- **Plan & approve before execution**: Natural-language team formation, member orchestration, task dependency DAGs, durable mailboxes and progress monitoring.
- **Global console & runtime controls**: Cross-workspace TeamConsole (live snapshots & read-only archive view), live pause/resume, captain & member model switching, direct messaging, task reassignment, member compaction, team archiving and MemberInspector context-pressure/token telemetry.
- **Persistent collaboration**: Durable members, failure handling, capability-based reassignment, cold recovery and Host-enforced route/model policies.
- **Optional quality gates**: Requirements, implementation, verification, review, repair and integration gates binding judgments to workspace artifact bytes.
- **Fish vendor artwork**: Eighteen vendor identities, role & vendor portraits, HD zoom preview, custom `artworkDir`, brand marks and route-aware captain portraits—missing art falls back `vendor+role → vendor → role` (not every vendor has every role).
- **Enable AgentTeam switch takeover**: Owns the official team switch in the model/reasoning menu; on exposes Fish `agent_teams_*` tools and the captain protocol for the Session while the bundle disables official `tool-agent-team` and `ui-agent-team` rows; off does not enable it.

## 🚀 Installation & Compatibility

```sh
# Bundle install (recommended, includes every member)
dsh plugin --profile <profile> add @fish-under-sea/dsh-fish@5.0.0

# Or install this member alone
dsh plugin --profile <profile> add @fish-under-sea/dsh-agent-teams-fish@5.0.0
```

The bundle already includes this member; do not mount twice. Restart DSH after installation (use the desktop plugin manager when no CLI is available).

- **Node.js**: `^24.22.3 || >=26.13.1`
- **Recommended Host**: `0.4.0-rc.1` (compatible with `>=0.4.0-rc.1 <0.5.0-0`, rejecting next-major prereleases such as `0.5.0-alpha.1`; older host lines should install their matching historical release)
- **Support Authority**: [compatibility.json](compatibility.json) is the exact compatibility source of truth; desktop and core versions are distinct.

## 📖 Migration & Configuration

- **Scoped package migration**: The old unscoped npm name `dsh-agent-teams-fish` moved to `@fish-under-sea/dsh-agent-teams-fish`. Update direct dependencies, bundle names and profile override `name` values while keeping `id: agent-teams`; never load both sources.
- **State & defaults**: State defaults to workspace `.agent-teams`, `memberProvider` to `spawn`, and custom `artworkDir` uses machine-local paths. Neither the rename nor the repository merge changes configuration fields or the team data format.
- **Safety & boundaries**: Back up securely first; members consume real model quota; tool policies are deployment-owned and cannot be bypassed by renaming; the plugin does not auto-repair logs, delete historical events or replay interrupted work—diagnose old corruption separately.

## 🛠️ Development Checks

Build artifacts under `lib/` are committed with the source, so publishing does not depend on a local build; `src/` and the build configuration are kept in full for rebuilds inside either repository:

```sh
pnpm install --frozen-lockfile
pnpm --filter @fish-under-sea/dsh-agent-teams-fish typecheck
pnpm --filter @fish-under-sea/dsh-agent-teams-fish build
pnpm --filter @fish-under-sea/dsh-agent-teams-fish verify
```

The `dsh-agent-teams-doctor` CLI inspects manifests and dependency closure only; it does not prove runtime behavior or identify the current process. Real Host and UI acceptance tests are separate.

## 🤝 Attribution, Release Notes & License

Based on [NanmiCoder/dsh-agent-teams](https://github.com/NanmiCoder/dsh-agent-teams) (original author Relakkes / 程序员阿江, MIT). Upstream READMEs, NOTICE and release history are preserved. The source baseline is synced to upstream tag **v0.1.34**, versioned alongside the `dsh-fish` bundle.

- [5.0.0](release-notes/v5.0.0.md)
- [4.0.0](release-notes/v4.0.0.md)
- [2.0.0](release-notes/v2.0.0.md)
- [1.1.0](release-notes/v1.1.0.md)
- [1.0.2](release-notes/v1.0.2.md)
- [1.0.1](release-notes/v1.0.1.md)
- [1.0.0](release-notes/v1.0.0.md)
- [Historical notes](https://github.com/Fish-under-sea/dsh-fish/tree/main/packages/dsh-agent-teams-fish/release-notes)
- [NOTICE](NOTICE.md) · [LICENSE](LICENSE)
