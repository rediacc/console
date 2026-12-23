---
title: "清理"
description: "移除孤立的数据存储产物、未知的仓库镜像和本地配置中的残留，以回收磁盘空间并保持状态一致。"
category: "Guides"
tags:
  - storage
  - operations
subcategory: data-protection
order: 12
language: zh
sourceHash: "7c796148c7e3e6a2"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# 清理

清理会移除不再对应任何现存资源的状态。两条命令涵盖两个范围，各自都可以独立运行。两者默认都会直接应用更改，所以请先运行 `--dry-run`。

| 命令 | 清理对象 |
|---|---|
| `rdc machine prune <machine>` | 机器上的数据存储产物，以及可选的孤立或未知的仓库镜像 |
| `rdc config prune` | 本地配置中的残留：证书缓存、已过期的归档、悬空引用 |

数据块存储中的快照不在这里清理。服务器会按照[保留策略](/zh/docs/backup-restore-retention)清理它们。若要回收现存仓库内部的空间，请使用 [`rdc repo trim`](/zh/docs/repositories-storage#reclaim-space-with-trim)。

## 机器清理

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

基础运行会清理被删除的仓库留下的东西：空的挂载目录、过期的锁文件、被终止的备份运行留下的快照、孤立的 VS Code 沙箱、孤立的防火墙链，以及不再活跃的仓库的孤立 SSH `authorized_keys` 条目。有些类别会暴露出其他类别，所以第二次运行会处理连带的内容。数据存储干净时，试运行会以 `No orphaned resources found. Datastore is clean.` 结束。

### 删除仓库镜像

两个需要选择启用的参数还会删除仓库镜像。两者都会先检查：在机器上已挂载或正在运行的仓库会被报告并跳过，`--force-delete-mounted` 可覆盖这一点。

- `--orphaned-repos` 比较粗放。它会删除所有未出现在 `~/.config/rediacc/` 中任何配置文件里的镜像，包括其他工具创建的分叉。
- `--prune-unknown` 比较精准，是日常清理的首选。它只删除不在任何配置中、且在机器状态镜像里没有分叉标记的镜像。

### 第 3 阶段：`--prune-unknown`（精准）

```bash
rdc machine prune server-1 --prune-unknown --dry-run
rdc machine prune server-1 --prune-unknown
```

在状态镜像出现之前创建、且之后没有重新挂载过的仓库，无论它们是什么，在 `rdc repo list -m` 中都会显示为 `unknown`。删除之前请先查看试运行的结果。

## 配置清理

`rdc config prune` 只作用于本地配置文件，不使用 SSH。它清理三类内容：

1. **证书缓存条目**，其仓库、机器或 GUID 已不在配置中。
2. **已过期的归档仓库**，即删除超过 90 天的仓库。较新的条目会保留，并连同剩余天数一起报告，因为每个条目都保存着打开其仓库备份的磁盘密钥。
3. **悬空引用**：绑定到已不存在的策略的机器，以及指名已不存在仓库的策略过滤条件。

```bash
rdc config prune --dry-run
rdc config prune
rdc config prune --certs-only
rdc config prune --archives-only
rdc config prune --refs-only
```

| 参数 | 作用 |
|------|--------|
| `--purge-archived` | 无论宽限期如何，删除所有归档仓库及其磁盘密钥。之后将无法再打开这些仓库的备份。执行前会先询问，代理会被拒绝 |
| `--orphan-repos` | 移除未放置在任何机器上的仓库条目。它们的凭证会永久丢失，所以请先运行 `rdc config reconcile` |
| `--gone-machine-repos` | 归档放置在已不在配置中的机器上的条目。只选择这一类 |

活跃的资源、凭证、账户块和已知主机从不会被触及。

## 迁移：状态镜像回填

`--prune-unknown` 背后的镜像是在分叉时以及每次保存仓库状态时写入的，所以从未重新挂载过的旧仓库没有它。回填是在机器上由运维人员执行的任务：`sudo renet repository backfill-state-mirror --mark-as-fork <guid>,...`。

## 安全

- **多个配置。** `--orphaned-repos` 会读取每个配置文件，所以 `production.json` 中的仓库在针对 `staging.json` 的清理中得以保留。过时的配置会失去这种保护。
- **归档条目。** 用 `--archive-config` 移除的仓库，在 90 天内都可以用 `rdc repo admin archive restore <guid>` 恢复，其备份也保留同样长的时间。之后两条清理命令都会删除该条目。
- **镜像的宽限期。** `rdc machine prune --orphaned-repos` 会把归档仓库的镜像在机器上保留 7 天。`--grace-days` 优先于 `defaults.pruneGraceDays`，后者优先于 7。用 `rdc config field set --pointer /defaults/pruneGraceDays --new 14` 设置默认值。这不会缩短 90 天。

## 相关内容

- [保留与存储](/zh/docs/backup-restore-retention)
- [仓库](/zh/docs/repositories)
- [备份下载](/zh/docs/backup-download)
