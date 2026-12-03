---
title: "实时迁移规则"
description: "为检查点和恢复给容器打标签，并编写能够经受恢复的应用。"
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: zh
sourceHash: "74182c661afa2aca"
sourceCommit: "ec7f8614b5825d019205c042b202b82f0afe8a79"
---

# 实时迁移规则

检查点和恢复（CRIU）会保存运行中容器的内存状态，使它们可以在同一台机器或另一台机器上从停止的地方继续运行。它按容器选择启用，应用必须能够容忍恢复所引起的连接重置。

## 用标签选择启用

给每个需要保留进程状态的容器添加 `rediacc.checkpoint=true`。没有该标签的容器，例如数据库和缓存，会重新启动，并通过各自的机制恢复（预写日志或只追加文件）。CRIU 由 `rdc machine setup` 安装。

```yaml
labels:
  - "rediacc.checkpoint=true"
```

不要手动设置 CRIU 的能力。`renet compose` 会添加带标签容器所需的最低限度内容：少量额外的能力、没有 AppArmor 约束，以及主机用户命名空间。没有标签的容器保持更严格的默认姿态。Docker 默认的 seccomp 配置文件保持不变。

## 检查点流程

| 命令 | 作用 |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | 在停止之前保存进程状态。下一次 `repo up` 会恢复它。这是同一台机器上的主要流程。 |
| `rdc repo push <repo> --to <machine> --checkpoint` | 捕获带标签容器的内存和磁盘状态并传输卷。在目标上恢复。 |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | 把运行中的父仓库的状态克隆到分叉中。分叉的 `repo up` 会在父仓库继续运行的同时恢复它。 |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | 连同进程状态一起迁移仓库。 |
| `rdc repo up <repo> --skip-checkpoint` | 忽略已保存的状态并重新启动。 |

当检查点数据存在时，`repo up` 会自动恢复它。恢复遵循 compose 的 `depends_on`：数据库先启动并变为健康，然后才恢复带标签的应用容器。

持有父仓库环回地址的已恢复进程会被重定向到分叉自己的地址，所以它们使用分叉的数据，绝不会使用父仓库的数据。

## 编写能经受恢复的应用

- **恢复之后 TCP 连接是失效的。** 没有任何受支持的流程会保留已建立的连接，所以每个持久连接（数据库连接池、websocket、队列）都必须处理 `ECONNRESET` 并重新连接。
- 使用会自动重新连接的连接池库。
- 为库内部抛出的失效套接字错误添加兜底措施，例如 Node.js 中的 `uncaughtException` 处理程序。
- 不要动重启策略。它们会被自动管理。
- 通过服务名称而不是 Docker DNS 名称连接其他服务。

[心跳模板](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat)是一个参考实现。

## 相关内容

- [Rediacc 规则](/zh/docs/rules-of-rediacc)
- [备份与恢复](/zh/docs/backup-restore)
- [仓库](/zh/docs/repositories)
- [实时迁移教程](/zh/docs/tutorial-live-migration)
