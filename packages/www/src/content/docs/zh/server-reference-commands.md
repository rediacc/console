---
title: "服务器参考：命令"
description: "服务器上用于仓库、compose、守护进程、代理、状态、检查点和维护的 renet 命令。"
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3.1
language: zh
sourceHash: "c5377af213da0ba6"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# 服务器参考：命令

`renet` 是服务器端的二进制文件，需要 root 权限（`sudo`）。大多数任务都有对应的 `rdc` 命令，它会处理凭证和机器解析，从工作站操作时更推荐使用。运行 `renet <command> --help` 可查看每个参数。布局和工作流程请参见[服务器参考](/zh/docs/server-reference)。

## 仓库

| 任务 | 命令 |
|---|---|
| 列出 | `renet repository list` |
| 详情 | `renet repository status --name {uuid}` |
| 创建 | `renet repository create --name {uuid} --network-id {id} --size 2G` |
| 启动（挂载，然后 `up()`） | `renet repository up --name {uuid} --network-id {id} --password-stdin` |
| 停止（`down()`） | `renet repository down --name {uuid} --network-id {id}` |
| 分叉（即时、写时复制） | `renet repository fork --name {uuid} --tag {tag}` |
| 运行时扩容 | `renet repository expand --name {uuid} --size 4G` |
| 连同所有数据一起删除 | `renet repository delete --name {uuid} --network-id {id}` |

## Compose 与 Docker

```bash
sudo renet compose -- up -d
sudo renet compose -- logs -f
sudo renet docker --network-id {id} -- ps
sudo renet docker --network-id {id} -- logs -f {container}
```

请在包含 `docker-compose.yml` 的目录中运行 compose。

## 状态

```bash
renet ps                      # overall status
renet list all                # system, containers and repositories
renet list containers         # containers across all daemons
renet list repositories       # status and disk usage
renet ips --network-id {id}   # IP allocations of one network
```

## 守护进程

每个仓库都有自己的 Docker 守护进程：

```bash
renet daemon status --network-id {id}
renet daemon start  --network-id {id}
renet daemon stop   --network-id {id}
renet daemon logs   --network-id {id}
```

## 代理

```bash
renet proxy status      # proxy and router health
renet proxy routes      # configured routes
renet proxy refresh     # re-read routes from running containers
renet proxy up          # start (and `down` to stop)
renet proxy logs
```

路由来自容器标签。参见[网络](/zh/docs/networking)。

## 检查点

检查点会保存运行中容器的状态（CRIU）：

```bash
renet checkpoint create   --network-id {id}
renet checkpoint restore  --network-id {id}
renet checkpoint validate --network-id {id}
```

## 备份

请使用 `rdc backup snapshot` 以及 `rdc repo push` 或 `rdc repo pull`，而不是 `renet backup` 命令，因为它们会管理凭证和机器解析。参见[备份与恢复](/zh/docs/backup-restore)。

## 维护

```bash
renet prune --dry-run       # preview orphaned networks and IPs
renet prune                 # remove them
renet datastore status      # datastore health
renet datastore validate    # filesystem integrity check
renet datastore expand      # grow the datastore online
```

## 文件系统沙箱

进入仓库的 SSH 会话运行在 Landlock 文件系统沙箱中。`renet sandbox-exec --detect` 会报告内核是否支持它。

## Hub

`renet hub` 用于安装和管理每个用户的环境。参见 [Hub](/zh/docs/hub)。

## 相关内容

- [服务器参考](/zh/docs/server-reference)
- [服务器参考：存储](/zh/docs/server-reference-storage)
- [rdc 与 renet](/zh/docs/rdc-vs-renet)
