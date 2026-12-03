---
title: 存储与加密
description: 仓库如何用 LUKS 加密、两种数据存储后端以及 Kubernetes 仓库
category: Concepts
tags:
  - repositories
  - storage
subcategory: architecture
order: 0.1
language: zh
sourceHash: "ba59d5b5e6625120"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# 存储与加密

仓库是保存在每台机器数据存储中的 LUKS 加密磁盘镜像。本页介绍加密模型、两种数据存储后端和 Kubernetes 仓库。整体设计请参见[架构](/zh/docs/architecture)。

## LUKS 加密

仓库存储在服务器的数据存储中（默认为 `/mnt/rediacc`）。每个仓库：

1. 拥有随机生成的加密口令，称为凭证。
2. 是一个镜像文件 `{datastore}/repos/{guid}.img`。
3. 在被访问时用 `cryptsetup` 打开。

凭证保存在 CLI 配置中，**绝不**保存在服务器上，因此没有它就无法读取数据。启用自动启动后，服务器上会保留一个辅助密钥文件，使仓库能在开机时挂载。

## 存储后端

后端在 `datastore init` 时一次性选定。

| 后端 | 字节存放位置 | 分叉的实现方式 |
|---|---|---|
| **本地**（默认） | 机器磁盘上基于 loop 设备的 BTRFS 文件系统，内部是 LUKS 镜像 | 一次 `cp --reflink=always` |
| **Ceph RBD** | 来自外部 Ceph 集群的 RBD 镜像，上面是普通 BTRFS | RBD 快照、保护和克隆 |

两种后端提供相同的仓库模型，因此 `repo` 命令、备份和分叉的行为完全一致。使用 Ceph 时，数据存储层不使用 LUKS，租户之间的隔离来自 RADOS 命名空间。初始化各后端请参见[机器设置](/zh/docs/setup)，数据存储命令请参见[服务器参考](/zh/docs/server-reference)。

## Kubernetes 仓库

一台机器还可以托管**集群**。集群是容器，Kubernetes 仓库是其中的一个命名空间。

- 每个节点的集群状态都保存在一个写时复制的镜像文件中，因此集群以一组镜像的形式进行分叉和迁移。
- Kubernetes 仓库就是命名空间 `<repo>` 及其卷。持久卷是独立的写时复制单元，这使每个仓库的分叉保持相互独立。
- `KUBECONFIG` 的注入方式与 Docker 仓库注入 `DOCKER_HOST` 的方式相同。

`rdc cluster fork` 会克隆整个集群及其数据，`rdc cluster migrate` 则以很短的切换时间把它迁移到另一台机器或另一个数据中心。模型、命令和实测的切换时间请参见 [Kubernetes](/zh/docs/kubernetes)。

## 相关内容

- [架构](/zh/docs/architecture)
- [机器设置](/zh/docs/setup)
- [Kubernetes](/zh/docs/kubernetes)
