---
title: "服务器参考"
description: "仓库文件在哪里、哪些后台服务让仓库保持运行，以及 Rediacc 服务器上的日常任务。"
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3
language: zh
sourceHash: "8a22892414c7dfef"
sourceCommit: "c2b666acb2624f552dd9dc3e32771ae87f056860"
---

# 服务器参考

当某项任务需要的不止日常的 `rdc` 命令时，本页介绍 Rediacc 服务器能提供什么：仓库文件在哪里、什么让仓库保持运行，以及如何完成常见任务。大部分工作都用 `rdc` 在工作站上完成。整体设计请参见[架构](/zh/docs/architecture)，Rediacc 的两个组成部分请参见 [CLI 与服务器代理](/zh/docs/cli-and-server-agent)。

## 目录布局

数据存储保存着机器上的每个仓库，默认位于 `/mnt/rediacc`。仓库的文件只有在挂载期间才可读取，用 `rdc term connect my-app` 打开的 shell 会从仓库内部开始。每个服务都有自己的目录：

```
{service}/
├── docker-compose.yml
├── Rediaccfile
└── data/
```

Docker 镜像、卷和容器数据也存储在仓库内部，因此它们随仓库一起加密，并随仓库一起进入备份和分叉。

## Systemd 服务

Rediacc 代理以后台服务的形式在机器上运行，正常运行时无需任何照看。它们会：

- 为每个已挂载的仓库运行一个隔离的 Docker 守护进程。
- 让反向代理的路由与运行中的容器保持同步。
- 开机时挂载自动启动的仓库，并每隔几分钟重启任何已宕机的自动启动仓库。

`rdc machine status server-1` 会显示这些服务，`rdc machine health server-1` 会报告未在运行的服务。升级之后，`rdc machine restart-services server-1` 会把它们切换到新版本。参见[开机自动启动](/zh/docs/services-autostart)。

## 常见任务

### 在容器中运行命令

```bash
rdc repo exec my-app -c {container} -i -- bash
```

### 配置更改之后重新创建服务

在工作站上再次运行 `rdc repo up`：

```bash
rdc repo up my-app
```

发生变化的容器会被重新创建。在仓库 shell 中，于包含 `docker-compose.yml` 的目录里运行 `renet compose -- up -d`，可对单个服务完成同样的操作。

### 查找哪个守护进程运行着某个容器

```bash
rdc machine status server-1
```

报告会列出每个仓库及其容器。`rdc repo status my-app` 会把范围缩小到一个仓库。

### 创建并启动仓库

1. 创建它。仓库默认是加密的：

   ```bash
   rdc repo create my-app -m server-1 --size 2G
   ```

2. 把 `docker-compose.yml` 和一个 `Rediaccfile` 添加到仓库中。
3. 启动它：

   ```bash
   rdc repo up my-app
   ```

## 提示

- 在保存 `docker-compose.yml` 的目录中运行 compose。
- 部署之后，绝不要更改 `.rediacc.json` 中服务的地址槽位。
- 时不时运行 `rdc machine prune server-1 --dry-run`，查找残留的资源。
- 在有风险的更改之前，先做一次备份快照（`rdc backup snapshot`）。
- 丢失仓库的密码就意味着丢失其数据。

## 相关内容

- [服务器参考：命令](/zh/docs/server-reference-commands)
- [服务器参考：存储](/zh/docs/server-reference-storage)
- [网络](/zh/docs/networking)
- [Hub](/zh/docs/hub)
