---
title: "数据存储"
description: "为保存加密仓库的存储池确定大小、扩容并选择后端。"
category: "Guides"
tags:
  - getting-started
  - storage
subcategory: setup
order: 3.1
language: zh
sourceHash: "52f6f62f6b96fb4b"
sourceCommit: "ec7f8614b5825d019205c042b202b82f0afe8a79"
---

# 数据存储

数据存储是机器上保存仓库镜像的存储池。`rdc machine setup` 默认创建本地数据存储：服务器自身磁盘上由文件支撑的 BTRFS 文件系统。这种后端适合几乎所有单机部署，除了服务器本身不需要任何其他东西。

## 确定数据存储的大小

`rdc machine setup` 上的 `--datastore-size` 接受可用磁盘的百分比（`95%`，默认值）或 `50G`、`1T` 等绝对大小。仓库的大小在 `repo create` 时单独设定，并且可以在运行时增长，所以无需过度配置。

查看机器上的可用空间：

```bash
rdc machine status server-1 --system
```

## 扩大数据存储

在线调整大小，使用 `rdc datastore list` 打印出的数据存储名称：

```bash
rdc datastore resize ds-server-1 --size 200G
```

数据存储内的仓库卷用 `rdc repo expand`（运行中）或 `rdc repo resize`（已停止）单独扩容。

## 使用 Ceph 作为共享存储

对于共享或横向扩展的存储，请改为在外部 Ceph 集群上创建数据存储。数据存储位于 RBD 镜像上，上面是 BTRFS，分叉使用 RBD 写时复制克隆，而不是 BTRFS reflink。

```bash
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image datastore-server1 --size 100G
```

| 选项 | 描述 |
|--------|-------------|
| `--backend <type>` | `local`（由文件支撑，留在机器上）或 `rbd`（Ceph，可在机器之间移动） |
| `--pool <name>` | Ceph 存储池，默认为 `rbd` |
| `--image <name>` | RBD 镜像名称，默认为数据存储名称 |
| `--cluster <name>` | 把数据存储绑定到 Kubernetes 集群；之后它只保存 Kubernetes 仓库 |

配置中只保存存储池和镜像的名称。Ceph 密钥环保留在机器上。

## 在命名的数据存储上创建仓库

```bash
rdc repo create my-app -m server-1 --datastore ds-server-1 --size 10G
```

## 移动或停用数据存储

| 任务 | 命令 |
|------|---------|
| 显示状态 | `rdc datastore status <datastore>` |
| 连接到另一台机器 | `rdc datastore attach <datastore> --to <machine>` |
| 与其机器断开 | `rdc datastore detach <datastore>` |
| 分叉数据存储 | `rdc datastore fork <datastore> --tag <tag>` |
| 删除 | `rdc datastore delete <datastore>` |

## 相关内容

- [机器设置](/zh/docs/setup)，了解三条命令的起步方法
- [架构](/zh/docs/architecture)，了解两种后端的比较
- [Kubernetes](/zh/docs/kubernetes)，了解集群和持久卷
- [仓库](/zh/docs/repositories)，了解创建和调整仓库大小
