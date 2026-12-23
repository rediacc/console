---
title: "机器间复制"
description: "把仓库推送到另一台机器，再拉回来，列出推送留下的内容，并在机器之间迁移仓库。"
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.3
language: zh
sourceHash: "19df592b8f855896"
sourceCommit: "e74547261db50cfecb370f1611f0eb33b10900e4"
---

# 机器间复制

`rdc repo push` 和 `rdc repo pull` 通过 SSH 在配置中已有的两台机器之间复制加密仓库。复制本身不涉及账户服务器或云存储。这两条命令都需要有效的仓库许可证，免费许可证就足够（[每种操作需要什么](/zh/docs/subscription-licensing-operations)）。如需时间点历史，请改用[快照](/zh/docs/backup-restore-snapshots)。

每条命令作用于一个仓库，用引用指定（`name`、`name:tag` 或 `name@machine`）。没有针对所有仓库的形式。

## 推送

```bash
rdc repo push my-app --to server-1
```

镜像以相同的 GUID 复制，所以这是备份或迁移，而不是分叉。若要得到独立的副本，请先运行 `rdc repo fork`，再推送该分叉。首次推送会传输整个镜像。之后的推送无需任何参数，只针对保留的基础镜像发送变化的块。副本以备份产物的形式存放，而不是运行中的仓库。用下面的命令把它变成仓库：

```bash
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

| 选项 | 作用 |
|--------|--------|
| `--to <remote>`、`--to-machine <machine>` | 目标。存储名称会被拒绝 |
| `--provision <provider>` | 目标不存在时，通过云提供商创建 |
| `--checkpoint` | 先创建 CRIU 检查点，适用于标记为 `rediacc.checkpoint=true` 的容器 |
| `--force` | 覆盖已有的备份 |
| `--bwlimit <limit>` | 传输限速，例如 `10M` |
| `--delta-base <guid>`、`--strategy <auto\|physical\|shared>` | 显式选择基础镜像或块差异策略 |

## 拉取

```bash
rdc repo pull my-app --from server-1 --up
```

1. 如果仓库已挂载，先卸载。拉取会拒绝覆盖已挂载的仓库，基于目录的仓库除外。
2. 运行拉取。`--from-machine`、`--force`、`--bwlimit`、`--delta-base` 和 `--strategy` 与推送相同。
3. 传入 `--up` 可在同一条命令中挂载并部署，也可以之后运行 `rdc repo up`。

## 查看推送留下了什么

```bash
rdc repo list --machine server-1
```

副本会以它自己的名称出现。带有原始 GUID 的第二行是保留的基础镜像，它使下一次推送可以增量进行。`rdc backup list --machine <machine>` 只读取计划运行的 `hot/` 和 `cold/` 文件夹，所以不会显示推送的副本。

## 迁移

```bash
rdc repo migrate my-app@server-1 --to server-2
```

迁移分两个阶段传输：仓库运行期间的批量复制，以及为传输增量而进行的短暂停机。它移动的是仓库，所以之后源镜像会被删除。传入 `--keep-source` 可以保留。推送则不会改动源。

| 选项 | 作用 |
|--------|--------|
| `--provision <provider>` | 通过 `hetzner` 或 `linode` 等提供商创建目标 |
| `--checkpoint` | 同时迁移进程内存 |
| `--skip-dns` | 跳过更新 DNS 记录 |
| `--bwlimit`、`--delta-base`、`--strategy` | 与推送相同 |

## 相关内容

- [备份与恢复](/zh/docs/backup-restore)
- [备份下载](/zh/docs/backup-download)
- [仓库](/zh/docs/repositories)
