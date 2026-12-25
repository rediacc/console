---
title: "验证与修复备份"
description: "检查快照能否恢复，证明磁盘密钥有效，修复损坏的数据块，抢救剩余内容，并阅读失败告警。"
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.5
language: zh
sourceHash: "c85e91efbd4a61a6"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# 验证与修复备份

上传成功的快照，还不等于能够恢复的快照。每个快照都带有一个验证状态，下面的检查会改变它。

| 状态 | 设置者 | 证明了什么 |
|-------|--------|--------|
| `unverified` | 每个新快照 | 尚未证明任何事 |
| `verified` | 运行后的抽查、`--deep`，或一次干净的 `--store` 检查 | 锚点或已存储的数据块与其哈希一致 |
| `proven` | `rdc backup check` 或 `--restore-test` | 磁盘密钥能够打开真实内容 |
| `failed` | 任何发现问题的检查 | 不可依赖 |

`failed` 的快照会一直保持失败，直到一次读取了相同数据的检查通过。保留策略还会保留每个流最新的 `verified` 快照和最新的 `proven` 快照，删除其中任何一个都会被拒绝。

## 运行检查

```bash
rdc backup verify my-app --deep
rdc backup verify my-app --store
rdc backup verify my-app --restore-test
rdc backup check my-app
```

- `--deep` 会在机器上重新计算每个单元的哈希。
- `--store` 让服务器重新计算每个已存储数据块的哈希，并指出任何缺失或损坏的数据块。检查范围包括该仓库、它的分叉以及它在其他机器上的副本，因为它们共享数据块。
- `--restore-test` 会从存储中把锚点的快照恢复到一个临时名称下，进行比较，然后删除该副本。当源机器没有足够的空闲空间时，`--restore-to <machine>` 可在别处运行。
- `rdc backup check` 取此仓库由其所在机器生成的最新快照，用磁盘密钥打开它的列表，并把一个文件恢复到临时目录。分叉请用 `name:tag` 检查。`--path <file>` 用来选择文件。没有存储列表的快照不会被标为 `proven`。

前三个选项不能组合使用。计划单元不持有磁盘密钥，所以 `check` 和 `--restore-test` 要在 CLI 中运行。每月运行一次 `check`、每季度运行一次 `--restore-test` 是合理的频率。

## 计划验证

`rdc backup schedule` 会在每次运行后对随机单元添加一次抽查，并添加一个每日定时器，每次运行完整验证一个仓库，轮流遍历所有仓库。策略的 `verify` 块可以调整这些行为。

## 在每台机器上证明可以恢复

从未走完一次往返的机器，就不算已经备份。

1. 运行 `rdc backup snapshot my-app`。
2. 用 `rdc backup manifests my-app -o json` 确认。
3. 运行 `rdc backup restore my-app@server-1 -m server-1 --as my-app-drill --at <snapshot-id>`。
4. 比较该副本，然后运行 `rdc repo delete my-app-drill --yes`。

线上的仓库不受影响。在这一步通过之前，请让任何旧的备份方案继续运行。

## 修复与抢救

```bash
rdc backup repair my-app --dry-run
rdc backup repair my-app
rdc backup restore my-app@server-1 -m server-1 --at <snapshot-id> --as my-app-salvage --salvage
```

`repair` 会让服务器重新读取每个损坏的对象，仅当仍然不正确时才删除它，并从机器的锚点重新上传该单元。当有备份占用该谱系时它会拒绝执行，会把受影响的快照标记为 `failed`，并且在锚点缺少某个数据块时以非零状态退出。`--dry-run` 不会更改任何内容。

`--salvage` 用于无法修复的快照。它只会恢复到新名称之下，把损坏的单元写成空洞，按字节范围列出它们，并以 `restored-damaged` 和非零状态退出。仓库的加密头部出现空洞会使镜像无法打开，但远离损坏单元的单个文件仍可通过 `--path` 恢复。

## 列表密钥

快照列表是用一个公钥封装的，CLI 会在计划部署时安装该公钥。`rdc backup toc-key sync my-app --dry-run` 会检查它，`--replace` 会换成另一个。没有列表的快照仍然可以整体恢复。

## 失败告警

快照或验证失败，或者某个流不再汇报，会以每个订阅每天一封摘要邮件的形式送达账户，由门户“通知”页面上的备份健康偏好控制。`rdc machine health` 会显示失败的验证并以非零状态退出。目标会增加它们自己的告警，参见[关键级备份](/zh/docs/backup-restore-critical)。

## 相关内容

- [备份与恢复](/zh/docs/backup-restore)
- [备份快照](/zh/docs/backup-restore-snapshots)
