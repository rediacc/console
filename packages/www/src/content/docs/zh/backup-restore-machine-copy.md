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
sourceHash: "a0edcb303573dd26"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# 机器间复制

`rdc repo push` 和 `rdc repo pull` 通过 SSH 在配置中已有的两台机器之间复制加密仓库。复制本身不涉及账户服务器或云存储。这两条命令都需要有效的仓库许可证，免费许可证就足够（[每种操作需要什么](/zh/docs/subscription-licensing-operations)）。如需时间点历史，请改用[快照](/zh/docs/backup-restore-snapshots)。

每条命令作用于一个仓库，用引用指定（`name`、`name:tag` 或 `name@machine`）。没有针对所有仓库的形式。

## 在另一台机器上分叉

```bash
rdc repo fork my-app --tag staging --to server-1 --up
```

该命令会创建一个临时分叉，将它发送到 `server-1`，从第一台机器上删除这个临时分叉，并在目标机器上启动副本。配置中将它记为 `my-app-server-1:staging`。如果不加 `--up`，副本不会启动。

- 原应用继续运行，不会有任何改动。
- 应用的所有数据都会一起带过去，包括已保存的密码。资源限制也会一并带过去。
- 如果操作中断，请再次运行同一条命令。它会从中断处继续。

如果 `server-1` 没有域名，副本就没有公网地址。要为它分配一个地址：

```bash
rdc machine infra set server-1 --base-domain example.com
rdc machine infra push server-1
rdc repo up my-app-server-1:staging
```

## 推送

```bash
rdc repo push my-app --to server-1
```

镜像以相同的 GUID 复制，所以这是备份或迁移，而不是分叉。若要得到独立的副本，请[在另一台机器上创建分叉](#a-fork-on-another-machine)。首次推送会传输整个镜像。之后的推送无需任何参数，只针对保留的基础镜像发送变化的块。副本以备份产物的形式存放，而不是运行中的仓库。用下面的命令把它变成仓库：

```bash
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

| 选项 | 作用 |
|--------|--------|
| `--to <remote>`、`--to-machine <machine>` | 目标。存储名称会被拒绝 |
| `--provision <provider>` | 目标不存在时，通过云提供商创建 |
| `--checkpoint` | 此版本不接受。应用从其磁盘启动 |
| `--force` | 覆盖已有的备份 |
| `--bwlimit <limit>` | 传输限速，例如 `10M` |
| `--delta-base <guid>`、`--strategy <auto\|physical\|shared>` | 显式选择基础镜像或块差异策略 |

## 拉取

```bash
rdc repo pull my-app --from server-1 --up
```

1. 如果仓库已挂载，先卸载。拉取会拒绝替换正在使用的仓库，基于目录的仓库也包括在内。
2. 运行拉取。`--from-machine`、`--force`、`--bwlimit`、`--delta-base` 和 `--strategy` 与推送相同。
3. 传入 `--up` 可在同一条命令中挂载并部署，也可以之后运行 `rdc repo up`。

## 当目标端的副本可能更新时

只有当目标端的副本是所发送内容的一个较早状态时，推送或拉取才会替换它。每次日常刷新都属于这种情况，不会询问任何问题。

| 目标端的副本 | 会发生什么 |
|-----------------------------|--------------|
| 就是之前从这里传输后留在那里的内容 | 被替换 |
| 之后在那里被使用过，或者原位置放进了别的内容 | 在发送任何数据之前就拒绝传输，使用 `--force` 也一样 |
| 没有任何依据能证明哪一个更旧 | 移到一旁保留，传输继续进行 |

传输结果会指出被移到一旁保留的副本，并给出它的大小和最后写入时间。它会一直保留，直到有人将其删除。`rdc machine health` 会报告它，也会报告被拒绝的传输，并以退出码 1 结束，直到有人做出决定。在持有该副本的机器上，下面的命令会列出每一个这样的副本，以及用来恢复或删除它的命令：

```bash
sudo renet repository put-aside --list
```

更新后的第一次传输可能会把某个副本移到一旁保留一次，因为此前的传输没有留下记录。每个仓库只保留一个这样的副本。当又出现第二个无法确定的副本时，传输会被拒绝。

启动备用副本就算使用过它，之后向它进行的下一次推送会被拒绝。要试用备用副本，请在那里分叉该副本，再启动分叉。

写入按其时间来判断。如果基于目录的仓库中某个文件被写入后，又被改回了原先完全相同的时间（`rsync --inplace -t` 或 VeraCrypt 容器可能会这样做），rdc 就发现不了这次写入。

拉取不会事先检查可用空间。在执行拉取的机器上，它最多需要与仓库大小相当的空间。如果磁盘写满，拉取会失败，已取回的数据会被删除，那里的副本保持原样。

这一判断由发起传输的 rdc 做出，因此每台计算机以及每个执行推送的任务都需要使用当前版本的 rdc。

## 查看推送留下了什么

```bash
rdc repo list --machine server-1
```

副本会以它自己的名称出现。带有原始 GUID 的第二行是保留的基础镜像，它使下一次推送可以增量进行。`rdc backup list --machine <machine>` 只读取计划运行的 `hot/` 和 `cold/` 文件夹，所以不会显示推送的副本。

## 迁移

```bash
rdc repo migrate my-app@server-1 --to server-2
```

迁移分两个阶段传输：仓库运行期间的批量复制，以及为传输增量而进行的短暂停机。它移动的是仓库：之后旧机器上不再运行任何东西。它的磁盘会在那里保留至少 7 天，使用 `--keep-source` 时则保留到有人将其删除为止。参见[旧磁盘](/zh/docs/repositories-migrate#the-old-disk)。推送则不会改动源。

| 选项 | 作用 |
|--------|--------|
| `--provision <provider>` | 通过 `hetzner` 或 `linode` 等提供商创建目标 |
| `--checkpoint` | 此版本不接受。应用从其磁盘启动 |
| `--skip-dns` | 跳过更新 DNS 记录 |
| `--bwlimit`、`--delta-base`、`--strategy` | 与推送相同 |

## 相关内容

- [备份与恢复](/zh/docs/backup-restore)
- [备份下载](/zh/docs/backup-download)
- [仓库](/zh/docs/repositories)
