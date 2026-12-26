---
title: "迁移仓库"
description: "以较短的停机时间把仓库迁移到另一台机器，并在操作失败后清理残留。"
category: "Guides"
tags:
  - repositories
  - operations
subcategory: workloads
order: 4.4
language: zh
sourceHash: "43077971f9f377e3"
sourceCommit: "56c804ff06f0195b2f8e3d6748a08b1097e9fdf1"
---

# 迁移仓库

`rdc repo migrate` 把仓库从一台机器迁移到另一台机器。第一次复制在应用运行时进行。随后应用停止，此后的变更接着传输过去，应用在新机器上启动。停机时间包括应用的关闭、最后这次复制以及在新机器上的启动，通常是几秒到几分钟。

```bash
rdc repo migrate my-app@server-1 --to server-2
```

## 迁移如何进行

1. **预复制。** 在仓库于源端持续运行的同时传输数据。
2. **切换。** 仓库在源端停止，最后一遍同步剩余的更改，然后仓库在目标端启动。
3. **转换。** 路由指向新的机器，DNS 也会更新，除非给出了 `--skip-dns`。

默认情况下，迁移成功之后源镜像会被删除。传入 `--keep-source` 可保留它们。

![Repository Live Migration](/img/repo-migrate-flow.svg)

## 选项

| 选项 | 描述 |
|---|---|
| `--to <place>` | 目标机器或集群 |
| `--provision <provider>` | 先通过云提供商置备目标，例如 `hetzner` 或 `linode` |
| `--checkpoint` | 目前不接受。应用在目标机器上从其磁盘全新启动 |
| `--bwlimit <limit>` | 传输上限，例如 `12.5M`、`12Mi` 或 `100Mbps` |
| `--skip-dns` | 不更改 DNS 记录 |
| `--keep-source` | 迁移成功后保留源镜像 |
| `--delta-base <guid>`、`--strategy <strategy>` | 对切换增量的高级控制。参见[增量传输](/zh/docs/repo-branching-delta) |

## 推送还是迁移

| | `repo push` | `repo migrate` |
|---|---|---|
| 操作 | 复制 | 移动 |
| 之后的源 | 不变 | 被移除，除非带 `--keep-source` |
| 停机时间 | 无 | 短暂的切换 |
| DNS 更新 | 否 | 是，除非带 `--skip-dns` |
| 典型用途 | 备份、预发布克隆 | 更换机器 |

## 清理残留

删除仓库或从失败的操作中恢复之后，可能会残留孤立的挂载目录和锁文件。先预览，再移除：

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

只会移除没有对应仓库镜像的资源，非空的挂载目录绝不会被移除。完整的选项请参见[清理](/zh/docs/pruning)。

## 相关内容

- [仓库](/zh/docs/repositories)
- [实时迁移教程](/zh/docs/tutorial-live-migration)
- [迁移指南](/zh/docs/migration)
