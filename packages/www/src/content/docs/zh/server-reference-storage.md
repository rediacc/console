---
title: "服务器参考：存储"
description: "服务器上的数据存储后端：本地磁盘或 Ceph，两者上分叉的成本，以及用于集群节点的部署命令。"
category: "Concepts"
tags:
  - operations
  - storage
subcategory: architecture
order: 3.2
language: zh
sourceHash: "fbbb0debae14fc8c"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# 服务器参考：存储

数据存储保存机器的仓库。它要么是本地的（位于机器自己的磁盘上，也是默认选项），要么由外部 Ceph 集群支撑。后端在创建数据存储时选定。仓库命令在两者上的行为相同。命令概览请参见[服务器参考：命令](/zh/docs/server-reference-commands)。

## 初始化数据存储

```bash
# Local backend (default)
rdc datastore create ds-server-1 -m server-1 --size 50G

# Ceph backend: the datastore lives on an image in an external Ceph cluster
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image {name} --size 50G
```

选项以及移动和停用命令见[机器设置：数据存储](/zh/docs/setup-datastore)。

## 分叉的差异

- **本地：** 每个仓库用 `rdc repo fork` 单独分叉。
- **Ceph：** 仓库以同样的方式分叉，此外还可以用 `rdc datastore fork {datastore} --tag {tag}` 一次性分叉整个数据存储。

在两种后端上，分叉都与其来源共享未改变的数据，因此无论大小都能在几秒内就绪，并且只在发生改动时才占用额外的磁盘。模型请参见[架构](/zh/docs/architecture)。

在两种后端上，每个仓库都用自己的密钥加密。其下的 Ceph 卷不会再加密一次。在 Ceph 后端上，节点内存遵循 Ceph 集群自身的调优。第二台机器可以以只读方式挂接同一个数据存储，这适合读多写少的横向扩展。

## openSUSE Leap 上的 Ceph 软件包

在 openSUSE Leap 16.0 上，Rediacc 会从上游 OBS 仓库安装固定版本的 `ceph-common` 和 `cephadm`。OBS 只保留最新的构建，所以固定的版本会在 OBS 重新构建时消失。若要从副本安装，请把一个 URL 放在 `/etc/rediacc/ceph-zypper-mirror` 的第一行：

```bash
echo 'https://mirror.example.com/ceph-squid/16.0/' | sudo tee /etc/rediacc/ceph-zypper-mirror
```

镜像必须原样提供 OBS 仓库，因为签名检查保持开启。重新签名的仓库会被拒绝。环境变量 `REDIACC_CEPH_ZYPPER_MIRROR` 会覆盖该文件，无效的值会被忽略并记录一行日志。

## 集群节点

在集群节点上无需输入任何内容。`rdc repo up` 会把仓库 `manifests/` 文件夹中的文件应用到该仓库的命名空间。要使用 `kubectl`，请在工作站上用该集群的 kubeconfig 运行它：

```bash
rdc cluster kubeconfig prod          # prints an export line for KUBECONFIG; run that line
kubectl get pods --namespace orders    # the namespace has the name of the repository
```

用户工作流程见 [Kubernetes](/zh/docs/kubernetes)，由 `rdc cluster` 和仓库命令驱动。

## 相关内容

- [服务器参考](/zh/docs/server-reference)
- [Kubernetes 平台](/zh/docs/kubernetes-platform)
- [机器设置](/zh/docs/setup)
