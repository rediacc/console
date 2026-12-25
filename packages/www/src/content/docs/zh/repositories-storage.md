---
title: "仓库存储与容量规划"
description: "调整仓库大小，用 trim 把释放的空间归还给存储池，并让机器自动扩容和修剪仓库。"
category: "Guides"
tags:
  - repositories
  - storage
subcategory: workloads
order: 4.1
language: zh
sourceHash: "b29fc2faf638eb21"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# 仓库存储与容量规划

仓库的大小是一个最大值，而不是一次分配：仓库只有实际写入的数据才占用数据存储空间。有三个工具来管理它：resize 用于调整最大值，trim 用于把释放的块归还给存储池，大小策略则自动完成这两件事。

## 调整大小

```bash
rdc repo expand my-app --size 5G    # online, grow-only, zero downtime
rdc repo resize my-app --size 20G   # offline, grow or shrink
```

`repo expand` 在仓库已挂载时工作，且无法缩小。`repo resize` 需要先卸载仓库（`rdc repo down my-app --unmount`）。

## 用 trim 回收空间

删除仓库内的文件只会为该仓库释放空间。`repo trim` 会把这些块归还给共享的数据存储池，在线进行，没有停机时间。

```bash
rdc repo trim -m server-1                  # every mounted repository plus the datastore
rdc repo trim my-app                       # one repository
rdc repo trim -m server-1 --report-only    # show reclaimable space, trim nothing
rdc repo trim -m server-1 --docker         # also clear stopped containers, dangling images and build cache
```

- 正在进行备份的仓库会被跳过并报告，因为备份仍在引用它的块。
- 紧接着第一次之后再次 trim，会报告 0 字节。这是预期的。
- `--docker` 从不会移除带标签的镜像。`--docker-volumes` 还会移除未使用的卷，这会删除数据，且只能通过 CLI 使用。`--docker` 即使在备份期间也会运行。

若要更深入地清理仓库的 Docker 存储，请使用 `rdc repo prune`（在带 `--apply` 之前都只是试运行）。

## 自动大小策略

策略会启用在线自动扩容和计划的 trim。机器每隔几分钟应用一次策略。

```bash
rdc repo policy set -m server-1 --auto-trim true                       # machine-wide default
rdc repo policy set my-app --auto-grow true --max-quota 50G            # per repository
rdc repo policy get my-app                                             # stored and effective policy
```

| 参数 | 含义 | 默认值 |
|---|---|---|
| `--auto-grow` | 文件系统越过阈值时在线扩容 | 关闭 |
| `--max-quota` | 自动扩容的上限。与 `--auto-grow` 一起使用时必需：设置它就表示同意对存储池超额分配 | 无 |
| `--grow-threshold` | 触发扩容的文件系统已用百分比 | 85 |
| `--grow-step` | 每一步的增长量：绝对值（`10G`）或百分比（`20%`） | 20% |
| `--grow-when-free-bytes` | 当可用空间低于此大小时也会扩容 | 关闭 |
| `--auto-trim` | 运行计划的 trim | 关闭 |
| `--trim-interval` | 两次 trim 之间的最小小时数 | 24 |

保护措施：

- 当存储池的可用空间低于预留值时，自动扩容会拒绝执行。
- 同一个仓库的两次扩容之间，自动扩容会等待，并且从不会超过 `--max-quota`。
- 不会自动缩小任何内容。减小最大值仍需在仓库卸载状态下手动执行 `repo resize`。
- 每个仓库的设置会覆盖机器范围的默认值，重复的 `policy set` 只会更改传入的参数。

同一条命令还用于设置[资源限制](/zh/docs/repositories-limits)。

## 相关内容

- [仓库](/zh/docs/repositories)
- [清理](/zh/docs/pruning)
- [监控](/zh/docs/monitoring)
