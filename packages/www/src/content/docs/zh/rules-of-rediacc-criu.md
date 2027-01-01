---
title: "实时迁移规则"
description: "此版本不保存容器的内存：--checkpoint 有什么作用，以及这对应用意味着什么。"
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: zh
sourceHash: "a4eab4a6bc4c925a"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# 实时迁移规则

> 在此版本中，运行中容器的内存既不会保存，也不会恢复。每个应用都从其磁盘启动。

| 命令 | 作用 |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | 此版本会拒绝执行。应用从其磁盘启动。 |
| `rdc repo push <repo> --to <machine> --checkpoint` | 此版本会拒绝执行。应用从其磁盘启动。 |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | 此版本会拒绝执行。应用从其磁盘启动。 |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | 此版本会拒绝执行。应用从其磁盘启动。 |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | 此版本会拒绝执行。应用从其磁盘启动。 |
| `rdc repo up <repo> --skip-checkpoint` | 在此版本中不起作用：应用始终从其磁盘启动。 |
| `renet hub start --checkpoint` 和标签 `rediacc.hub.checkpoint` | 在此版本中不起作用：空闲容器会被移除，其工作区保留。 |
| 标签 `rediacc.checkpoint=true` | 在此版本中不起作用：它不保存任何内容，也不会给容器任何额外权限。应用启动时会说明这一点。 |

## 这对应用意味着什么

- **内存内容随停止而消失。** 容器仅保存在内存中的内容，在停止、移动或在另一台机器上启动之后就没有了，分叉也得不到它。必须保留的内容请存放在卷中。
- **连接也会中断。** 每个持久连接（数据库连接池、websocket、队列）都必须能自行重新连接。请使用能做到这一点的库。
- **运行中应用的副本**包含的是那一刻磁盘上的内容，就像断电之后一样。如需包含全部内容的副本，请先停止应用。
- **权限。** 服务如果自身需要某项能力（例如 `NET_ADMIN`），就在其 compose 文件中用 `cap_add` 写明。可接受哪些能力，请参见[能力标签](/zh/docs/services-privileges#capability-labels)。
- **重启策略**会被自动管理。不要改动它们。
- **地址。** 通过服务名称而不是 Docker DNS 名称连接其他服务。

## 早期版本保存的内存

应用可能仍保留着早期版本保存的内存内容。下次启动不会使用它：启动过程会把它移开并保留在卷中，应用从其磁盘启动。启动时会给出删除它的命令。

## 相关内容

- [Rediacc 规则](/zh/docs/rules-of-rediacc)
- [备份与恢复](/zh/docs/backup-restore)
- [仓库](/zh/docs/repositories)
- [实时迁移教程](/zh/docs/tutorial-live-migration)
