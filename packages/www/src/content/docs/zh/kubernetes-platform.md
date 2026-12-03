---
title: "Kubernetes 平台"
description: "Rediacc 集群的存储、支持的发行版、镜像仓库、服务 URL 和捆绑的第三方软件。"
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 6.5
language: zh
sourceHash: "aadc7f5875e60126"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Kubernetes 平台

本页介绍 Rediacc 集群在工作负载之下提供的内容：存储、Kubernetes 发行版、镜像拉取和服务 URL。命令请参见 [Kubernetes](/zh/docs/kubernetes) 和 [Kubernetes 集群](/zh/docs/kubernetes-clusters)。

## 存储

持久卷是独立的写时复制单元，所以每个仓库的分叉互不影响。有两种后端：

- **Ceph。** 卷是 Ceph 块镜像。Ceph 存储池由 renet 在 Kubernetes 之外置备，每个集群和每个分叉都有自己的命名空间以实现隔离。Ceph 也支撑普通的 Docker 仓库，集群分叉会在 Kubernetes 之下克隆镜像。
- **本地。** 没有 Ceph 时，每个卷都是机器数据存储中的一个小型写时复制镜像文件，分叉时克隆。

数据存储命令请参见[服务器参考](/zh/docs/server-reference-storage)。

## 发行版

| 发行版 | 状态 |
|---|---|
| k3s | 默认，内嵌并由 renet 安装。其自带的 Traefik 和负载均衡器已被禁用，改用 Rediacc 代理。 |
| 外部 | 自带 kubeconfig。健康检查和 kubeconfig 访问可用，生命周期命令会报告它们不适用。 |

集群分叉和迁移会拒绝在无法内嵌其状态的发行版上运行，并给出明确的错误。

## 镜像仓库

控制节点上可选的拉取透传缓存，可以避免上游的速率限制和被拒绝的拉取。它缓存 docker.io、ghcr.io 和 quay.io。点对点镜像让节点之间共享已拉取的镜像，通过 `rdc cluster create --embedded-registry` 启用。该仓库仅是缓存，分叉和迁移会携带集群已经持有的镜像。

## 服务 URL

Kubernetes 仓库的 URL 把命名空间放在最左侧的标签，把集群放在第二个：

```
{service}--{repo}.{cluster}.{machine}.{base}          repository
{service}--{repo}-{tag}.{cluster}.{machine}.{base}    fork
```

命名空间和分叉会继承父级的通配符证书和 DNS 记录，所以分叉的 URL 立即生效。路由器会发现带有 `rediacc.*` 值注解的服务，这是 Docker 标签在 Kubernetes 中的对应物。参见[网络](/zh/docs/networking)。

## 第三方软件

Rediacc 附带多个第三方二进制文件，k3s 就是其中之一。打印它们的版本、许可证和源码 URL：

```bash
rdc legal credits
rdc legal credits --licenses    # full license texts
```

## 相关内容

- [Kubernetes](/zh/docs/kubernetes)
- [Kubernetes 集群](/zh/docs/kubernetes-clusters)
- [架构](/zh/docs/architecture)
