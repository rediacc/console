---
title: "仓库资源限制"
description: "限制仓库的内存、CPU、磁盘 I/O 和进程数，并为其提供内存卷。"
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: zh
sourceHash: "80b5e823cf4a4121"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# 仓库资源限制

仓库默认没有内存、CPU 或 I/O 限制，所以一个繁忙的仓库可能会占用主机以及同一主机上其他所有仓库的资源。限制会约束整个仓库：它的容器、它的 Rediaccfile `up()` 和 `down()`，以及它的内存卷。

## 设置限制

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| 参数 | 含义 |
|---|---|
| `--memory-max` | 内存上限（`10G`）。达到上限时，仓库的某个容器会被 OOM 终止，而仓库之外的任何内容都不会 |
| `--memory-high` | 低于上限的限流点，超过它后会更积极地回收内存 |
| `--cpu-max` | 以核数（`4`、`2.5`）或百分比（`250%`）表示的 CPU 上限 |
| `--io-max` | 磁盘上限：`rbps=`、`wbps=`（每秒字节数）、`riops=`、`wiops=`（每秒操作数）的任意子集 |
| `--pids-max` | 进程数上限 |
| `--ram-volume` | 内存卷的大小（见下文） |
| `--clear-limits` | 移除所有限制和内存卷 |
| `--force` | 允许设置低于仓库当前用量的内存上限 |

- 值 `max` 会移除单项限制，例如 `--memory-max max` 或 `--io-max wbps=max`。
- 更改会应用到正在运行的仓库，无需重启。
- 达到上限时，只有持有最大进程的容器会被终止。其他容器和所有其他仓库继续运行。
- `rdc machine status` 会显示内存用量与上限的对比、OOM 终止次数和内存卷，并指出每一个没有内存上限的仓库。

## 谁可以更改限制

仓库的容器、Rediaccfile 和终端会话既不能读取也不能更改其限制。更改 grand 仓库限制的 AI 代理需要 `REDIACC_ALLOW_GRAND_REPO`，与路径授权相同。分叉则不需要。

分叉会继承其父仓库的限制和内存卷，所以设有上限的仓库的分叉绝不会无限制地运行。

## 内存卷

`--ram-volume 8G` 会在仓库挂载点内的 `.ram` 处为仓库提供一个内存盘。容器像绑定任何仓库路径一样绑定其中的路径，例如 `./.ram/data:/var/lib/data`。

它的页面计入内存上限，所以上限必须比卷的大小至少高出 1 GB。`--memory-max 10G --ram-volume 8G` 会被接受，而 `--memory-max 8G --ram-volume 8G` 会被拒绝。

| 事件 | 丢失什么 |
|---|---|
| `repo down --unmount`、计划内重启 | `down()` 没有保存的所有内容 |
| 崩溃、断电、计划外重启 | 自上次 `down()` 以来的所有内容 |
| 备份或分叉 | 该卷不属于镜像的一部分。分叉的 `up()` 会从父仓库最近一次保存的内容中恢复 |

卷挂载期间，`up()` 和 `down()` 会收到 `REDIACC_RAM_DIR`。推荐的做法是：在 `up()` 中，仅当 `$REDIACC_RAM_DIR/.restored` 不存在时，把已保存的数据恢复到 `$REDIACC_RAM_DIR`，然后创建该标记。在 `down()` 中，先停止服务，再把数据复制到仓库内一个用于保存的目录。

## 分叉的出站流量

`--egress <policy>` 设置分叉可以在网络上访问什么：`none`、`registry`、`open`，或以逗号分隔的主机列表。`--egress-shells bound|exempt` 选择终端和 VS Code 的 shell 是否遵循该策略。

## 相关内容

- [仓库](/zh/docs/repositories)
- [存储与容量规划](/zh/docs/repositories-storage)
- [服务](/zh/docs/services)
