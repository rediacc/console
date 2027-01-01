---
title: 架构
description: Rediacc 为每个仓库提供什么：CLI 与服务器代理、每个仓库独立的 Docker 守护进程和加密，以及配置存放的位置
category: Concepts
tags:
  - repositories
  - containers
subcategory: architecture
order: 0
language: zh
sourceHash: "0044f3aacab2aaa9"
sourceCommit: "c2b666acb2624f552dd9dc3e32771ae87f056860"
---

# 架构

Rediacc 由两个通过 SSH 通信的部分组成：运行在操作员工作站上的 `rdc` CLI，以及运行在每台服务器上的 Rediacc 代理。本页介绍它们如何分工、每个仓库获得什么样的隔离，以及配置存放在哪里。

## 完整技术栈

流量从互联网经由反向代理进入服务器上的各个仓库。每个仓库都是一个独立的隔离单元：

- **自己的 Docker 守护进程。** 容器、镜像、网络和卷都只属于一个仓库。
- **自己的私有网络范围。** 每个服务都有自己的地址，不同仓库的容器无法互相访问。
- **自己的加密密钥。** 仓库以加密形式静态存储，密钥保存在客户的配置中。

反向代理（Traefik）会发现所有仓库中正在运行的容器，并把公网流量路由给它们，无需手动配置代理。参见[网络](/zh/docs/networking)。

## 两个工具

- **rdc** 运行在 macOS、Linux 或 Windows 上。它读取本地配置，通过 SSH 连接服务器并驱动 Rediacc 代理。
- **Rediacc 代理**以 root 权限运行在服务器上。它管理加密仓库及其 Docker 守护进程、服务编排和反向代理。`rdc` 负责安装它并使其保持最新。

每个 `rdc` 命令都通过 SSH 完成工作，所以无需手动 SSH 登录。关于这两个部分的经验法则，请参见 [CLI 与服务器代理](/zh/docs/cli-and-server-agent)。要搭建本地测试集群，请参见[实验性虚拟机](/zh/docs/experimental-vms)。

## rediacc 用户

`rdc machine setup` 会创建一个系统用户 `rediacc`，它拥有仓库文件并运行 Rediaccfile 函数。没有人以它登录。`rdc` 以配置的 SSH 用户（例如 `deploy`）连接，仓库相关的工作则以 `rediacc` 身份执行。

1. SSH 用户需要 `sudo` 权限。
2. 无论由哪个 SSH 用户管理，所有仓库数据都归 `rediacc` 所有。
3. Rediaccfile 中的 `up()` 和 `down()` 以 `rediacc` 身份运行。

## Docker 隔离

仓库启动时，会获得一个专用的 Docker 守护进程：

- 不同仓库的容器彼此不可见。
- 每个仓库都有自己的镜像缓存、网络和卷。
- 主机自身的 Docker 守护进程（如果有）保持独立。

Rediaccfile 函数和仓库 shell 会自动连到正确的守护进程，`DOCKER_HOST` 已预先设置好。守护进程的数据位于加密仓库内部，因此与主机和其他仓库隔离。

通过 `rdc term connect <repo>` 进入仓库的 AI 代理获得相同的隔离：一个无特权的 `rediacc` 会话，限定在该仓库及其唯一的守护进程内。先分叉的工作流程会为每个任务提供自己的分叉，所以代理永远不会接触 grand（生产）仓库。参见 [AI 代理安全与防护措施](/zh/docs/ai-agents-safety)。

## 配置结构

所有 CLI 状态都是 `~/.config/rediacc/` 下的一个 JSON 文件，例如 `rediacc.json`。默认配置在首次使用时创建，`rdc config init <name>` 则创建命名配置。直接 SSH 不需要任何外部服务。可选的[加密配置同步](/zh/docs/config-storage)会按团队存储同一个文件。各部分及安全编辑方法见[配置结构](/zh/docs/architecture-config)。

## 更多详情

- [存储与加密](/zh/docs/architecture-storage)，加密仓库、存储后端和 Kubernetes 仓库
- [配置结构](/zh/docs/architecture-config)，配置文件及其编辑方法

## 相关内容

- [CLI 与服务器代理](/zh/docs/cli-and-server-agent)
- [服务器参考](/zh/docs/server-reference)
- [安全模型](/zh/docs/security-model)
