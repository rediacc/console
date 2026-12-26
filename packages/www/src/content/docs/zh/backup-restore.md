---
title: "备份与恢复"
description: "把加密仓库快照到数据块存储，只上传发生变化的单元，每个快照都能直接恢复，或在另一台机器上保留一份副本。"
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7
language: zh
sourceHash: "0d2da61a5cca09fd"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# 备份与恢复

Rediacc 备份加密仓库，并可在同一台机器或另一台机器上恢复。离开机器的是密文，恢复时需要配置中该仓库的磁盘密钥。

存在两条相互独立的路径。以一种方式备份的仓库，并不等于也以另一种方式备份了。

| 路径 | 命令 | 用途 |
|------|---------|-----|
| 快照到数据块存储 | `rdc backup snapshot` | 可以回溯的历史。主要路径 |
| 另一台机器上的副本 | `rdc repo push`、`rdc repo pull` | 在直接掌控的硬件上保存当前状态。无需云账户 |

## 创建快照

```bash
rdc backup snapshot my-app
rdc backup manifests my-app
rdc backup usage
```

第一次运行会上传每个已写入的单元。之后的运行只上传存储中尚没有的单元，每个快照都可以直接恢复，没有增量链。快照需要机器能够访问的账户服务器，以及已获得许可的仓库；没有它们，命令会被拒绝，包括 `--dry-run`。参见[快照](/zh/docs/backup-restore-snapshots)。

## 恢复

`rdc backup restore` 会把备份变成运行中的仓库。无论是数据块存储，还是推送留在机器上的副本，用的都是同一条命令。

**恢复的第一条规则：** 切勿在客户的唯一副本上操作。请先制作副本，再恢复到新的位置。

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-yesterday --at <snapshot-id> --up
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

1. 用 `rdc backup manifests my-app -o json` 列出完整的快照 ID；表格中显示的是简短形式。列表中还包括其分叉的快照，以及它以前所在机器上的快照，每个都附有所属仓库和机器。
2. 用 `--at` 选择时间点，它接受快照 ID 或 RFC 3339 时间。时间会解析为此仓库在此机器上不晚于该时间的最新快照，没有更早快照的时间会被拒绝。在读取任何内容之前，恢复会说明该快照来自哪个仓库、哪台机器和什么时间。如果快照属于另一个仓库（例如某个分叉），会先询问；没有终端时则停止。
3. 用 `--as` 为结果命名。以新名称恢复不会覆盖任何内容，已存在的名称会被拒绝。
4. 添加 `--up` 可在传输后部署仓库。

在放置任何内容之前，恢复会用配置中的磁盘密钥对组装好的镜像做一次试打开。失败时不会放置任何内容，已下载的数据会保留以供重试。`--allow-unopenable` 会放置磁盘密钥更改之前的镜像。

存储在 Rediacc 中的密钥不会随恢复一起回来：恢复时不要加 `--up`，先用 `rdc repo secret set <repo> --key <KEY> --value - --current ""` 重新设置，再用 `rdc repo up <repo>` 启动仓库。参见[仓库密钥](/zh/docs/repositories-secrets)。

| 参数 | 作用 |
|------|--------|
| `--from <storeId>` | 只读取指定的一个存储，没有回退。参见[备份目标位置](/zh/docs/backup-destinations) |
| `--any-stream` | 与 `--at` 一起使用时，同时列出分叉和其他机器的备份，并询问使用哪一个。没有终端时，命令列出清单后停止；与快照 ID 一起使用时，该参数表示确认所指的是另一个仓库 |
| `--path <file-or-dir>` | 与 `--at` 一起使用，只恢复该路径 |
| `--to <dir>` | 与 `--path` 一起使用，指定放置位置 |
| `--no-seed` | 从存储获取每个数据块，以此证明存储可读 |
| `--salvage` | 与 `--as` 一起使用，跳过丢失的数据块继续进行。参见[验证与修复](/zh/docs/backup-restore-verify) |

[配置存储](/zh/docs/config-storage)可以在全新的机器上找回磁盘密钥。

备份只能用其仓库的磁盘密钥打开，账户从不以可读形式持有它。磁盘密钥保存在创建该仓库的工作站的配置中。

- **有配置存储时。** 运行 `rdc auth login`，再运行 `rdc vault enable`，添加新机器，然后恢复。解锁密钥或恢复码可以打开该存储。
- **没有配置存储时。** 把旧工作站的配置文件，或该文件的备份，复制到配置目录，并用 `--config <name>` 指定它。如果没有任何副本留下，就没有人能打开这些备份。只要在丢失之前运行过 `rdc vault enable`，就可以避免这种情况。

## 保留策略

服务器会按每个仓库谱系的保留策略清理快照。用 `rdc backup retention set my-app --keep-daily 7 --keep-weekly 4` 声明一个策略。规则、预览和延迟删除见[保留与存储](/zh/docs/backup-restore-retention)。

## 托管备份存储

门户中 `/account/backup-storage` 的“存储”页面会显示托管备份的用量与方案额度的对比，以及使用它的仓库。使用免费许可证的机器没有托管备份。超出额度后，已有的备份会保留，新的上传会被阻止，直到用量下降或方案升级。

## 本节内容

- [快照](/zh/docs/backup-restore-snapshots)：工作方式、成本和限制。
- [冷快照](/zh/docs/backup-restore-cold)：应用一致性运行。
- [机器间复制](/zh/docs/backup-restore-machine-copy)：推送、拉取和迁移。
- [保留与存储](/zh/docs/backup-restore-retention)：策略、延迟删除、用量。
- [验证与修复](/zh/docs/backup-restore-verify)：验证层级、磁盘密钥检查、抢救。
- [关键级备份](/zh/docs/backup-restore-critical)：目标、钩子、单元大小。
- [计划备份](/zh/docs/backup-restore-schedules)：策略与定时器。

## 相关内容

- [备份目标位置](/zh/docs/backup-destinations)
- [备份下载](/zh/docs/backup-download)
- [清理](/zh/docs/pruning)
