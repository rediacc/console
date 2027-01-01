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
sourceHash: "b56c2d2afe204f83"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
---

# 数据存储

数据存储是机器上保存其加密仓库的存储池。`rdc machine setup` 默认在服务器自身的磁盘上创建本地数据存储。这种后端适合几乎所有单机部署，除了服务器本身不需要任何其他东西。

## 确定数据存储的大小

`rdc machine setup` 上的 `--datastore-size` 接受可用磁盘的百分比（`95%`，默认值）或 `50G`、`1T` 等绝对大小。仓库的大小在 `repo create` 时单独设定，并且可以在运行时增长，所以无需过度配置。

查看机器上的可用空间：

```bash
rdc machine status server-1 --system
```

## 扩大数据存储

附加的本地数据存储（即 `rdc datastore list` 打印出的数据存储）需要离线调整大小。先停止其中的仓库，断开数据存储，调整大小，然后重新连接：

```bash
rdc datastore detach ds-server-1
rdc datastore resize ds-server-1 --size 200G
rdc datastore attach ds-server-1 --to server-1
```

如果调整大小被中断，请再次运行同一条命令。它会完成剩下的工作。

Ceph 上的数据存储只能扩容，并且在连接状态下扩容。请在持有它的机器上运行以下命令：

```bash
sudo renet datastore expand --name ds-server-1 --size 200G
```

`rdc machine setup` 创建的数据存储不在该列表中。请在机器上直接扩容，使用期间即可进行：

```bash
sudo renet datastore expand --path /mnt/rediacc --size 200G
```

数据存储内的仓库卷用 `rdc repo expand`（运行中）或 `rdc repo resize`（已停止）单独扩容。

## 使用 Ceph 作为共享存储

对于共享或横向扩展的存储，请改为在外部 Ceph 集群上创建数据存储。数据存储位于 Ceph 块镜像（RBD）上，可以在机器之间移动，其上的分叉与本地数据存储上的一样快。

```bash
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image datastore-server1 --size 100G
```

| 选项 | 描述 |
|--------|-------------|
| `--backend <type>` | `local`（位于机器自身的磁盘上，留在机器上）或 `rbd`（Ceph，可在机器之间移动） |
| `--pool <name>` | Ceph 存储池，默认为 `rbd` |
| `--image <name>` | RBD 镜像名称，默认为数据存储名称 |
| `--cluster <name>` | 把数据存储绑定到 Kubernetes 集群；之后它只保存 Kubernetes 仓库 |

配置中只保存存储池和镜像的名称。Ceph 密钥环保留在机器上。

## 在命名的数据存储上创建仓库

```bash
rdc repo create my-app --datastore ds-server-1 --size 10G
```

## 移动或停用数据存储

| 任务 | 命令 |
|------|---------|
| 显示状态 | `rdc datastore status <datastore>` |
| 连接到另一台机器 | `rdc datastore attach <datastore> --to <machine>` |
| 从已不存在的机器接管 | `rdc datastore attach <datastore> --to <machine> --force` |
| 与其机器断开 | `rdc datastore detach <datastore>` |
| 分叉数据存储 | `rdc datastore fork <datastore> --tag <tag>` |
| 删除 | `rdc datastore delete <datastore>` |

Ceph 上的数据存储同一时间只属于一台机器。`--force` 会将旧机器拒之门外，旧机器恢复后也不会再动该数据存储。这要求使用该数据存储的每台机器都运行当前版本：请逐台用 `rdc machine setup <machine>` 更新，并重启一次。旧版本不知道数据存储属于谁，可能会第二次挂载它，从而毁坏数据。旧版本还让其所有数据存储共用一个 Ceph 连接，因此切断它对其中一个的访问，也会使其他的停止。

当没有记录哪台机器是所有者时，最后使用该数据存储的可能是旧版本，此时单独使用 `--force` 会被拒绝。只有当那台机器保持关机，或永远不会再启动它的旧版本时，才可以加上 `--old-machine-is-gone`。分叉无法从已不存在的机器接管：请从它的父级创建一个新分叉。

每台机器的 Ceph 密钥都需要权限 `mon 'profile rbd'` 和 `osd 'profile rbd pool=<pool>'`。如果密钥权限更窄，数据存储在重启后会保持分离状态，`--force` 也会被拒绝。

## 相关内容

- [机器设置](/zh/docs/setup)，了解三条命令的起步方法
- [架构](/zh/docs/architecture)，了解两种后端的比较
- [Kubernetes](/zh/docs/kubernetes)，了解集群和持久卷
- [仓库](/zh/docs/repositories)，了解创建和调整仓库大小
