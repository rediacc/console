---
title: "实时迁移规则"
description: "在此版本中 rdc 如何处理 --checkpoint 和 --skip-checkpoint，以及该选项此前需要什么。"
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: zh
sourceHash: "9bf150bef905c00f"
sourceCommit: "db7931f78e508208a262baa775496c418dbb529a"
---

# 实时迁移规则

> 此版本不接受 `--checkpoint`。应用从其磁盘启动。本页描述的是在以后的版本中可能回归的内容。

| 命令 | 作用 |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | 此版本会拒绝执行。应用从其磁盘启动。 |
| `rdc repo push <repo> --to <machine> --checkpoint` | 此版本会拒绝执行。应用从其磁盘启动。 |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | 此版本会拒绝执行。应用从其磁盘启动。 |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | 此版本会拒绝执行。应用从其磁盘启动。 |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | 此版本会拒绝执行。应用从其磁盘启动。 |
| `rdc repo up <repo> --skip-checkpoint` | 在此版本中不起作用：应用始终从其磁盘启动。 |

## 在以后的版本中

该选项可能会在以后的版本中回归。以下是此前使用它所需的条件。

检查点和恢复（CRIU）会保存运行中容器的内存状态，使它们可以在同一台机器或另一台机器上从停止的地方继续运行。它按容器选择启用，应用必须能够容忍恢复所引起的连接重置。

### 用标签选择启用

给每个需要保留进程状态的容器添加 `rediacc.checkpoint=true`。没有该标签的容器，例如数据库和缓存，会重新启动，并通过各自的机制恢复（预写日志或只追加文件）。CRIU 由 `rdc machine setup` 安装。

```yaml
labels:
  - "rediacc.checkpoint=true"
```

不要手动设置 CRIU 的能力。`renet compose` 会添加带标签容器所需的最低限度内容：少量额外的能力、没有 AppArmor 约束，以及主机用户命名空间。没有标签的容器保持更严格的默认姿态。Docker 默认的 seccomp 配置文件保持不变。

### 检查点流程

当检查点数据存在时，`repo up` 会自动恢复它。内存镜像只有在其生成之后磁盘上没有运行过任何程序时才会恢复。否则应用从其磁盘启动，rdc 会说明这一点。恢复遵循 compose 的 `depends_on`：数据库先启动并变为健康，然后才恢复带标签的应用容器。

持有父仓库地址的已恢复进程会改为访问分叉自己的服务，所以它们使用分叉的数据，绝不会使用父仓库的数据。

### 编写能经受恢复的应用

- **恢复之后 TCP 连接是失效的。** 没有任何受支持的流程会保留已建立的连接，所以每个持久连接（数据库连接池、websocket、队列）都必须处理 `ECONNRESET` 并重新连接。
- 使用会自动重新连接的连接池库。
- 为库内部抛出的失效套接字错误添加兜底措施，例如 Node.js 中的 `uncaughtException` 处理程序。
- 不要动重启策略。它们会被自动管理。
- 通过服务名称而不是 Docker DNS 名称连接其他服务。

[心跳模板](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat)是一个参考实现。

### 检查点和恢复的限制

检查点有这些约束：

- **内核。** 两台机器都需要 Linux 6.1 或更高版本。
- **主机网络。** 使用自定义网络配置的容器无法做检查点。
- **内存。** 检查点的大小与进程的常驻内存相当。缓存 4 GB 的进程会产生 4 GB 的检查点。
- **同一机器上的实时分叉。** 在父仓库运行期间，`rdc repo fork <name> --tag <tag> --checkpoint` 之后再执行 `rdc repo up` 是可行的。恢复的进程会从父仓库的地址被重定向到分叉自己的地址，而恢复的 TCP 连接的第一次重用仍然会失败。

## 相关内容

- [Rediacc 规则](/zh/docs/rules-of-rediacc)
- [备份与恢复](/zh/docs/backup-restore)
- [仓库](/zh/docs/repositories)
- [实时迁移教程](/zh/docs/tutorial-live-migration)
