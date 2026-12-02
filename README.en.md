<div align="center">

# @fish-under-sea/dsh-agent-teams-fish

<p><a href="README.md">简体中文</a> · <a href="README.en.md"><b>English</b></a></p>

<p>
  <img alt="Status" src="https://img.shields.io/badge/Status-Maintained%20%7C%20%E5%B8%B8%E8%A7%84%E7%BB%B4%E6%8A%A4-1f6feb?style=flat-square">
  <a href="https://www.npmjs.com/package/@fish-under-sea/dsh-agent-teams-fish"><img alt="npm" src="https://img.shields.io/npm/v/%40fish-under-sea%2Fdsh-agent-teams-fish?label=npm&color=4f8cff&style=flat-square"></a>
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/badge/License-MIT-2ea44f?style=flat-square"></a>
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-ESM-3178c6?style=flat-square">
  <img alt="Node" src="https://img.shields.io/badge/Node-%3E%3D24.9-339933?style=flat-square">
</p>

<p><b>1.1.0 · Upstream v0.1.29 synced · Durable multi-agent teams plugin for DeepSeek Harness with Fish vendor artwork.</b></p>

</div>

> [!NOTE]
> **Maintenance Status: Maintained** — Actively maintained for upstream compatibility and key improvements. For flagship projects, visit [Fish-under-sea](https://github.com/Fish-under-sea).

## ✨ Features

- **Plan & approve before execution**: Natural-language team formation, member orchestration, task dependency DAGs, durable mailboxes, and right-sidebar tree monitoring.
- **Persistent collaboration**: Durable members, failure handling, capability-based reassignment, stop/resume, and Host-enforced route/model policies.
- **Optional quality gates**: Requirements, implementation, verification, review, repair, and integration gates binding judgments to artifacts.
- **Fish vendor artwork**: Eighteen vendor identities, role & vendor portraits, custom `artworkDir`, brand marks, and route-aware captain portraits—missing art falls back `vendor+role → vendor → role`.
- **Preset-only Host support**: Installs member persona and tool restrictions inside the child context; missing or corrupt restrictions refuse dispatch.

## 🚀 Installation & Compatibility

```sh
dsh plugin --profile <profile> add @fish-under-sea/dsh-agent-teams-fish@1.1.0
```

Also included in `@fish-under-sea/dsh-fish`; do not mount twice. Restart DSH after installation.

- **Node.js**: `>=24.9`
- **Recommended Host**: `0.2.2-rc.1` (older targets such as `0.2.1-rc.2` and `0.2.1-alpha.2` remain supported)
- **Support Authority**: [compatibility.json](compatibility.json) is the exact compatibility source of truth; desktop and core versions are distinct.

## 📖 Migration & Configuration

- **Scoped package migration**: The old unscoped npm name `dsh-agent-teams-fish` moved to `@fish-under-sea/dsh-agent-teams-fish`. Update direct dependencies, bundle names, and profile override `name` values while keeping `id: agent-teams`; never load both sources.
- **State & defaults**: State defaults to workspace `.agent-teams`, `memberProvider` to `spawn`, and custom `artworkDir` uses machine-local paths. Configuration fields and team data format are unchanged.
- **Safety & boundaries**: Back up securely first; members consume real model quota; tool policies are deployment-owned and cannot be bypassed by renaming; the plugin does not auto-repair logs, delete historical events, or replay interrupted work.

## 🛠️ Development Checks

Run these commands manually as needed (GitHub verification is manual-only; tag publishing uses committed build artifacts and skips already-published npm versions; the local `prepublishOnly` hook is removed):

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm build
pnpm verify
```

The `dsh-agent-teams-doctor` CLI inspects manifests and dependency closure only; real Host and UI acceptance tests are separate.

## 🤝 Attribution, Release Notes & License

Based on [NanmiCoder/dsh-agent-teams](https://github.com/NanmiCoder/dsh-agent-teams) (original author Relakkes / 程序员阿江, MIT). Upstream READMEs, NOTICE, and release history are preserved. 1.1.0 unifies identity and version, syncing the source baseline to upstream tag v0.1.29 (commit `369c278`).

- [1.1.0](release-notes/v1.1.0.md)
- [1.0.2](release-notes/v1.0.2.md)
- [1.0.1](release-notes/v1.0.1.md)
- [1.0.0](release-notes/v1.0.0.md)
- [Historical notes](https://github.com/Fish-under-sea/dsh-agent-teams-fish/tree/main/release-notes)
- [NOTICE](NOTICE.md) · [LICENSE](LICENSE)
