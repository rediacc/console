---
title: "服务器参考：命令"
description: "用于服务器上仓库、compose、守护进程、代理、状态和维护的 rdc 命令，以及少数在服务器本身上运行的命令。"
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3.1
language: zh
sourceHash: "d732fc8522eecb7b"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# 服务器参考：命令

每项服务器任务都有一个从工作站运行的 `rdc` 命令，它会处理凭证并解析目标机器。少数命令在服务器本身上运行，即在 Rediaccfile 中，或在用 `rdc term connect` 打开的 root shell 中。任何命令加上 `--help` 即可查看所有参数。工作流程请参见[服务器参考](/zh/docs/server-reference)。

## 仓库

| 任务 | 命令 |
|---|---|
| 列出 | `rdc repo list -m server-1` |
| 详情 | `rdc repo status my-app` |
| 创建 | `rdc repo create my-app -m server-1 --size 2G` |
| 启动（挂载，然后 `up()`） | `rdc repo up my-app` |
| 停止（`down()`） | `rdc repo down my-app` |
| 分叉（无论大小，几秒内就绪） | `rdc repo fork my-app --tag {tag}` |
| 运行时扩容 | `rdc repo expand my-app --size 4G` |
| 删除，磁盘保留至少 7 天 | `rdc repo delete my-app` |
| 恢复已删除的应用 | `rdc repo undelete my-app` |

## Compose 与 Docker

在 Rediaccfile 中，`up()` 和 `down()` 使用服务器上的 Rediacc 代理的命令 `renet compose` 启动和停止服务：

```bash
renet compose -- up -d
renet compose -- down
```

在工作站上，使用 `rdc` 读取日志并在容器中运行命令：

```bash
rdc repo logs my-app -c {container}
rdc repo exec my-app -c {container} -- ps aux
```

请在包含 `docker-compose.yml` 的目录中运行 compose。

## 状态

```bash
rdc machine status server-1        # system, repositories, containers and services
rdc repo list -m server-1          # repositories with status and disk usage
rdc repo status my-app             # one repository: mount, daemon, containers, disk
```

## 守护进程

每个仓库都有自己的 Docker 守护进程，随仓库一起启动和停止：

```bash
rdc repo status my-app             # is the daemon running
rdc repo health my-app             # run the repository's health checks
rdc repo repair my-app             # run its repair steps, then check again
```

## 代理

```bash
rdc machine infra show server-1    # proxy, DNS and certificate configuration
rdc machine infra push server-1    # apply it to the machine
```

在服务器上，`sudo renet proxy status`、`sudo renet proxy routes` 和 `sudo renet proxy health` 会报告代理、其路由以及路由的健康状况。路由来自容器标签。参见[网络](/zh/docs/networking)。

## 备份

请使用 `rdc backup snapshot` 以及 `rdc repo push` 或 `rdc repo pull`。它们会管理凭证和机器解析。参见[备份与恢复](/zh/docs/backup-restore)。

## 维护

```bash
rdc machine prune server-1 --dry-run   # preview leftover resources
rdc machine prune server-1             # remove them
rdc datastore list server-1            # datastores on the machine
rdc datastore status <datastore>       # one datastore: usage, repositories, snapshots
rdc repo trim -m server-1              # return freed space to the datastore
rdc machine repair server-1            # run the safe fixes for health findings
```

## 文件系统沙箱

使用 `rdc term connect my-app` 或 `rdc vscode connect my-app` 进入仓库的 shell 会话只能访问该仓库的文件。这一限制由服务器施加，无需任何配置。

## Hub

`renet hub` 用于在服务器上安装和管理每个用户的环境。参见 [Hub](/zh/docs/hub)。

## 相关内容

- [服务器参考](/zh/docs/server-reference)
- [服务器参考：存储](/zh/docs/server-reference-storage)
- [CLI 与服务器代理](/zh/docs/cli-and-server-agent)
