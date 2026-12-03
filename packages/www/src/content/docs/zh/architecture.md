---
title: 架构
description: Rediacc 的工作原理：rdc 与 renet 的分工、每个仓库独立的 Docker 守护进程，以及状态存放的位置
category: Concepts
tags:
  - repositories
  - containers
subcategory: architecture
order: 0
language: zh
sourceHash: "1c3bbab113f92902"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# 架构

Rediacc 由两个通过 SSH 通信的工具组成：运行在操作员工作站上的 `rdc`，以及运行在每台服务器上的 `renet`。本页介绍它们如何分工、仓库如何隔离，以及配置存放在哪里。

## 完整技术栈

流量从互联网经由反向代理进入相互隔离的 Docker 守护进程，每个守护进程都由加密存储支撑。

![Full Stack Architecture](/img/arch-full-stack.svg)

每个仓库都有自己的 Docker 守护进程、环回 IP 子网（一个 /26，64 个地址）和 LUKS 加密的 BTRFS 卷。路由服务器会发现所有守护进程中正在运行的容器，并把路由信息提供给 Traefik。

## 两个工具

![Two-Tool Architecture](/img/arch-two-tool.svg)

- **rdc** 运行在 macOS、Linux 或 Windows 上。它读取本地配置，通过 SSH 连接服务器并调用 renet。
- **renet** 以 root 权限运行在服务器上。它管理加密磁盘镜像、Docker 守护进程、服务编排和反向代理。

每个 `rdc` 命令都会变成一次在服务器上运行 renet 的 SSH 调用，所以无需手动 SSH 登录。关于该使用哪个工具的经验法则，请参见 [rdc 与 renet](/zh/docs/rdc-vs-renet)。要搭建本地测试集群，请参见[实验性虚拟机](/zh/docs/experimental-vms)。

## rediacc 用户

`rdc machine setup` 会创建一个系统用户 `rediacc`（UID 7111，shell 为 `/sbin/nologin`），它拥有仓库文件并运行 Rediaccfile 函数。没有人以它登录。`rdc` 以配置的 SSH 用户（例如 `deploy`）连接，renet 则通过 `sudo` 以 `rediacc` 身份执行仓库相关的工作。

1. SSH 用户需要 `sudo` 权限。
2. 无论由哪个 SSH 用户管理，所有仓库数据都归 `rediacc` 所有。
3. Rediaccfile 中的 `up()` 和 `down()` 以 `rediacc` 身份运行。

## Docker 隔离

仓库挂载时，renet 会为它启动一个专用的 Docker 守护进程，其套接字以仓库的网络 ID 命名：

```
/var/run/rediacc/net-2816/docker-2816.sock
```

- 不同仓库的容器彼此不可见。
- 每个仓库都有自己的镜像缓存、网络和卷。
- 主机自身的 Docker 守护进程（如果有）保持独立。

Rediaccfile 函数会自动获得指向正确套接字的 `DOCKER_HOST`。守护进程的数据位于仓库的加密挂载内部，因此与主机和其他仓库隔离。

通过 `rdc term connect <repo>` 进入仓库的 AI 代理获得相同的隔离：它位于自己挂载命名空间中的无特权 `rediacc` 会话，范围限定在那一个守护进程。先分叉的工作流程还会为每个任务增加一个写时复制的分叉，所以代理永远不会接触 grand（生产）仓库。参见 [AI 代理安全与防护措施](/zh/docs/ai-agents-safety)。

## 配置结构

所有 CLI 状态都是 `~/.config/rediacc/` 下的一个 JSON 文件，例如 `rediacc.json`。默认配置在首次使用时创建，`rdc config init <name>` 则创建命名配置。直接 SSH 不需要任何外部服务。可选的[加密配置同步](/zh/docs/config-storage)会按团队存储同一个文件。字段、分区和安全编辑方法见[配置结构](/zh/docs/architecture-config)。

## 更多详情

- [存储与加密](/zh/docs/architecture-storage)，LUKS 仓库、存储后端和 Kubernetes 仓库
- [配置结构](/zh/docs/architecture-config)，配置文件及其编辑方法

## 相关内容

- [rdc 与 renet](/zh/docs/rdc-vs-renet)
- [服务器参考](/zh/docs/server-reference)
- [安全模型](/zh/docs/security-model)
