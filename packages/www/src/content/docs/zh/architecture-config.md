---
title: 配置结构
description: CLI 配置文件、各部分包含的内容以及如何安全地编辑
category: Concepts
tags:
  - cli
  - configuration
subcategory: architecture
order: 0.2
language: zh
sourceHash: "bd1035f5e4167cbf"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# 配置结构

每个配置都是 `~/.config/rediacc/` 中的一个 JSON 文件。默认配置是 `rediacc.json`，命名配置则以其名称作为文件名（`production.json`）。字段按用途分组，顶层的 `schemaVersion`（当前为 `3`）让 CLI 能够拒绝它无法理解的文件。

```json
{
  "schemaVersion": 3,
  "id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "version": 47,
  "defaults": { "machine": "prod-1", "universalUser": "rediacc" },
  "credentials": { "ssh": { "privateKey": "...", "publicKey": "...", "knownHosts": "..." } },
  "resources": {
    "machines": { "prod-1": { "ip": "203.0.113.50", "user": "deploy", "port": 22 } },
    "repositories": { "webapp": { "repositoryGuid": "...", "credential": "...", "networkId": 2816 } }
  },
  "encryption": { "mode": "plaintext" }
}
```

## 各部分

| 部分 | 内容 |
|---|---|
| `id`、`version` | 固定的 UUID 和每次更改后递增的计数器，用于检测配置存储上的并发编辑 |
| `defaults` | 非敏感的默认值，例如 `machine`、`language` 和 `universalUser` |
| `credentials` | SSH 密钥对和 known hosts，以及 DNS API 令牌 |
| `resources.machines` | 每台机器的 SSH 连接详情 |
| `resources.repositories` | 每个仓库的 GUID、加密凭证和网络 ID |
| `resources.backupStrategies` | 计划、模式、保留策略和目标位置 |
| `infra` | 证书和 DNS 设置 |
| `encryption.mode` | `plaintext`（默认）或 `master-password` |
| `remote` | 仅当配置同步到[加密配置存储](/zh/docs/config-storage)时才存在 |

使用 `master-password` 时，每个密钥会单独加密，只有当命令读取密钥时才会出现提示，所以 `rdc machine list` 从不询问。

## 安全地编辑

优先使用 CLI，而不是文本编辑器。

```bash
rdc config field set --pointer /resources/machines/prod-1/port --new 2222
rdc config field set --pointer /credentials/cfDnsApiToken --current "$OLD" --new "$NEW"
rdc config edit
rdc config edit --dump
rdc config audit log --since 24h
rdc config audit verify
```

- `config field set` 更改单个值。敏感字段需要 `--current`，以证明知道旧值。
- `config edit` 为人工打开一个已脱敏的编辑器。`--dump` 会打印一份只读副本，供脚本和代理安全使用。
- `config audit` 列出每一次更改、拒绝和显示明文。

该文件包含 SSH 密钥、仓库凭证和令牌，因此以 `0600` 权限写入。切勿分享或提交它。敏感字段[默认会被脱敏](/zh/docs/ai-agents-safety)，只有在交互式终端上使用 `--reveal` 才会以明文显示。

## 已同步的配置

已同步的配置只发送加密内容，服务器会拒绝尝试在未证明旧值的情况下更改敏感值、或者丢弃受保护字段的写入。参见[配置存储安全](/zh/docs/config-storage-security)和[安全模型](/zh/docs/security-model)。

## 相关内容

- [架构](/zh/docs/architecture)
- [配置存储](/zh/docs/config-storage)
- [注册与同步](/zh/docs/config-storage-sync)
