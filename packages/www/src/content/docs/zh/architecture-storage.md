---
title: 存储与加密
description: 仓库如何以加密形式静态存储（密钥保存在客户的配置中）、两种数据存储后端以及 Kubernetes 仓库
category: Concepts
tags:
  - repositories
  - storage
subcategory: architecture
order: 0.1
language: zh
sourceHash: "f5d9b49f65289ae0"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

# 存储与加密

在两种存储后端上，每个仓库都用自己的密钥加密静态存储，密钥保存在客户的配置中。仓库保存在每台机器的数据存储中。本页介绍加密能保护什么、两种数据存储后端和 Kubernetes 仓库。整体设计请参见[架构](/zh/docs/architecture)。

仓库存储在服务器的数据存储中（默认为 `/mnt/rediacc`）。每个仓库：

1. 拥有随机生成的口令，称为磁盘密钥。
2. 整体加密：应用数据、Docker 镜像和卷全部包含在内。
3. 只在挂载期间、并且只能用其磁盘密钥解锁。

磁盘密钥保存在 CLI 配置中，**绝不**保存在服务器上，因此当应用停止并锁定时，没有它任何人都无法读取数据，即使拥有服务器 root 权限或其磁盘副本也不行。应用运行期间，拥有服务器 root 权限的人可以读取。启用自动启动后，服务器上会保留一个辅助密钥，使仓库能在开机时挂载。参见[自动启动](/zh/docs/services-autostart)。

## 存储后端

后端在创建数据存储时一次性选定。

| 后端 | 数据存放位置 | 分叉 |
|---|---|---|
| **本地**（默认） | 机器自身磁盘上的数据存储 | 无论大小都能在几秒内就绪，只有分叉发生改动时才占用额外磁盘 |
| **Ceph RBD** | 外部 Ceph 集群上的镜像 | 同上，并且可以用 `rdc datastore fork` 一次分叉整个数据存储 |

两种后端提供相同的仓库模型，因此 `repo` 命令、备份和分叉的行为完全一致。使用 Ceph 时，租户在 Ceph 集群内部相互隔离。在两种后端上，每个仓库都用自己的密钥加密。其下的 Ceph 卷不会再加密一次。初始化各后端请参见[机器设置](/zh/docs/setup)，数据存储命令请参见[服务器参考](/zh/docs/server-reference)。

## Kubernetes 仓库

一台机器还可以托管**集群**。集群是容器，Kubernetes 仓库是其中的一个命名空间。

- 集群连同其状态和数据，作为一个整体进行分叉和迁移。
- Kubernetes 仓库就是命名空间 `<repo>` 及其卷。每个仓库的持久卷都独立于其他仓库进行分叉。
- `KUBECONFIG` 的注入方式与 Docker 仓库注入 `DOCKER_HOST` 的方式相同。

`rdc cluster fork` 会克隆整个集群及其数据，`rdc cluster migrate` 则以很短的切换时间把它迁移到同一 Ceph 存储上的另一台机器。模型、命令和实测的切换时间请参见 [Kubernetes](/zh/docs/kubernetes)。

## 相关内容

- [架构](/zh/docs/architecture)
- [机器设置](/zh/docs/setup)
- [Kubernetes](/zh/docs/kubernetes)
