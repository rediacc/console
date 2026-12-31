---
title: "Kubernetes"
description: "用与 Docker 相同的仓库模型运行 Kubernetes：仓库就是命名空间，运行中的集群可以连同数据一起分叉或迁移。"
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 6
language: zh
sourceHash: "93422edf05f86ba9"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Kubernetes

Kubernetes 集群遵循与 Docker 仓库相同的模型。集群是一组命名的机器，仓库是其中的一个命名空间，分叉会即时复制数据。运行中的集群连同其数据，可以被分叉，或以很短的切换时间迁移到同一 Ceph 存储上的另一台机器。工作负载会在目标位置重新启动，所以这是有实测数据的切换，而不是零停机。迁移到另一个 Ceph 存储上的集群属于实验性功能：命令支持这样做，但尚未经过端到端验证。

集群运行 [k3s](https://k3s.io/)，由 Rediacc 安装和管理。

## 概念

| 概念 | Docker 仓库 | Kubernetes 仓库 |
|---|---|---|
| 运行环境 | 隔离的 Docker 守护进程 | 集群中的命名空间 |
| 环境变量 | `DOCKER_HOST` | `KUBECONFIG` |
| 部署方式 | Rediaccfile 中的 `renet compose` | `manifests/` 中的文件，由 `rdc repo up` 应用 |
| 分叉 | 仓库的副本 | 命名空间及其卷的副本 |
| 整体复制 | 不适用 | `rdc cluster fork`、`rdc cluster migrate` |

集群节点会注册为名为 `<cluster>-<pool>-<n>` 的普通机器。状态和终端命令在它们上面照常使用。到备份存储的备份只涵盖 Docker 仓库：集群中的仓库不包括在内。

## 在集群中创建仓库

仓库的归属决定其运行环境。没有类型参数。

```bash
rdc repo create orders -m server-1 --size 10G     # Docker repository on a machine
rdc repo create orders --datastore prod --size 10G  # Kubernetes repository: namespace "orders" in cluster "prod"
```

大多数仓库命令都接受 Kubernetes 仓库，并自行解析其位置：`fork`、`push`、`pull`、`up`、`down`、`resize`、`sync` 等等。若要直接使用 `kubectl`：

```bash
rdc cluster kubeconfig prod    # fetches and caches the kubeconfig, prints the KUBECONFIG export
```

## 在集群上部署

`rdc repo up` 会把仓库 `manifests/` 文件夹中的每个文件应用到该仓库的命名空间，然后运行 Rediaccfile 的 `up()`。子文件夹不会被读取。清单不需要在 Rediaccfile 中写任何命令：

```bash
up() { :; }
down() { :; }
```

两个函数中都会设置 `KUBECONFIG`，而不会设置 `DOCKER_HOST`。包含 `renet compose` 的 Rediaccfile 在集群上会被拒绝，因此一个 Rediaccfile 无法同时用于机器和集群。Rediacc 不会把 compose 文件转换成清单。

## 分叉仓库

```bash
rdc repo fork orders --tag joseph
```

这会在同一个集群中创建命名空间 `orders-joseph`，复制每个卷，并部署工作负载。有 Cloudflare 令牌时，分叉的 URL 会在父级的通配符证书下立即生效。无论数据多大，分叉总是复制数据，且只需几秒钟。URL 请参见[网络](/zh/docs/networking)。

## 分叉或迁移整个集群

整个集群的操作作用于整个环境及其所有仓库：

```bash
rdc cluster fork prod --to spare --tag staging   # clone onto another cluster's nodes, parent keeps running
rdc cluster migrate prod --to server-2           # stop, attach the volumes on server-2, start again
rdc cluster rehearse prod --on spare             # fork, bring up, check health, discard
```

复制是崩溃一致的，与断电重启相同。默认情况下，集群分叉会把写入保存在临时覆盖层中（`--writes local`）。传入 `--writes ceph` 可得到持久的克隆。分叉的目标必须是另一个集群，因为两个集群无法共用同一台主机。

## 相关内容

- [Kubernetes 集群](/zh/docs/kubernetes-clusters)：声明、置备、扩缩和快照
- [Kubernetes 平台](/zh/docs/kubernetes-platform)：存储、发行版、镜像仓库和 URL
- [网络](/zh/docs/networking)
- [架构](/zh/docs/architecture)
