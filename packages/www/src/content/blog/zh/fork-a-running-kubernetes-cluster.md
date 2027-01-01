---
title: "连同数据一起 fork 运行中的 Kubernetes 集群"
description: "把整个运行中的 Kubernetes 集群连同数据复制一份用于演练，或者以很短的切换时间迁移到另一台机器。实测数字见正文。"
author: Rediacc
publishedDate: 2026-07-07T00:00:00.000Z
updatedDate: 2026-12-17
category: announcement
tags:
  - announcement
  - kubernetes
  - migration
  - disaster-recovery
featured: true
language: zh
audience: "在 Kubernetes 上运行有状态应用、需要贴近真实的测试副本或需要迁移集群的平台团队"
readerProblem: "测试一次升级或迁移一个集群，就意味着从备份重建，耗时数小时，而且仍然拿不到线上的实时数据。"
benefit: "单节点约 85 秒即可得到运行中集群的完整副本，数据一并带上，原集群照常对外服务。"
proofSource:
  - packages/www/src/content/blog/en/fork-a-running-kubernetes-cluster.md
  - packages/www/src/content/docs/en/kubernetes.md
  - packages/www/src/content/docs/en/kubernetes-clusters.md
sourceHash: "c2625d2748bf8021"
sourceCommit: "a1bc5dcac4aac75431173faecba0f9c5aa26b299"
translatedFrom: en
---

> 2026-12-13 更新：数字已在当前架构上重新测量。

> **TL;DR.** 在 Kubernetes 上运行有状态应用的平台团队，很少能拿到一份贴近生产的副本来做测试；而迁移集群通常意味着长时间停机再恢复。Rediacc 可以把整个运行中的集群连同数据 fork 出来，单节点约 85 秒。在我们的测试实验室里，复制期间原集群回应了 4943 次健康检查中的 4941 次（99.96%）。

## 问题所在

一次 Kubernetes 升级、一次存储变更或一次有风险的部署，都值得先在真实环境上演练。现实中，演练往往跑在一个早已走样的预发布集群上：数据不同，卷不同，配置还是上个季度的。从备份搭一份忠实的副本要花好几个小时，等它跑起来，数据也已经过时了。

把集群迁到另一台机器，问题也一样。常规做法是先备份、停机、在别处恢复，然后祈祷没有漏掉什么。

## 带来的改变

- **在真实集群上演练。** 一条命令就能得到一个独立的集群，应用、设置和卷数据都一样，原集群继续运行。
- **迁移时的切换时间短且可测。** 工作负载短暂停止，然后带着数据在目标机器上重新启动。
- **与单个应用相同的模型。** Kubernetes 应用就是集群里的一个命名空间，可以像任何仓库一样 fork。集群容纳命名空间，每个命名空间就是一个仓库。

一句话概括：Rediacc 把集群的节点磁盘和每一个持久卷当作一个整体来保存，可以整体复制或迁移。具体模型见 [Kubernetes 文档](/zh/docs/kubernetes)。

## 实际操作

```bash
# Clone an entire cluster, including its repos' data, into a new cluster
rdc cluster fork prod --to spare --tag staging

# Move an entire cluster, including its repos' data, to another machine on the same Ceph storage
rdc cluster migrate prod --to server-2
```

这并不是一套新的 Kubernetes。Rediacc 可以替团队运行 k3s，也可以用现有集群自己的 kubeconfig 接入，清单文件保持不变。它可以运行在团队自己的 KVM 主机上，也可以运行在 Linode 这类提供私有 VLAN 的云上。节点池把存储密集型和计算密集型的节点分开，两边可以各自扩容。

## 实测证据

在我们的 KVM 测试实验室中端到端测量：

| 操作 | 结果 | 实测 |
|---|---|---|
| 整个集群 fork，单节点 | 得到一个拥有独立身份的集群，原集群继续服务 | 约 85 秒 |
| 整个集群 fork，多节点 | 同上，跨多个节点 | 125 到 161 秒 |
| fork 期间原集群的健康检查 | 已回应 | 4943 次中的 4941 次（99.96%） |
| 在同一 Ceph 存储上把集群迁到另一台机器 | 编排器统计的停机时间 | 21.6 秒 |
| 同一次迁移，从开始到结束完整统计 | 包括在源端释放卷的时间 | 53 到 56 秒 |

做计划时应以较长的那个迁移数字为准。

Velero 和 Kasten K10 这类备份工具会备份集群，并将其恢复到另一个集群中。Cluster API 的 `clusterctl move` 迁移的是集群的定义，而不是数据。Ceph RBD 镜像把卷复制到第二个集群用于灾难恢复，并不是迁移集群。集群 fork 则让原集群保持运行，同时把数据一起带过去。

## 局限

- **迁移会有停机。** 切换期间工作负载会在目标机器上重启。这不是热迁移，上面的停机时间是真实存在的。
- **副本是崩溃一致的。** fork 或迁移得到的状态，与突然断电后的状态相同。数据库会像断电后那样自行恢复，所以需要干净关闭的应用，应先停止或先把写入刷盘。
- **实验室数字只代表实验室。** 换一套硬件、换一种集群规模，数字都会变化。在向任何人承诺切换窗口之前，请先在团队自己的设备上测量。
- **迁移限于同一个 Ceph 存储。** 21.6 秒这个数字，针对的是共享该存储的机器之间的迁移。迁移到另一个 Ceph 存储上的集群属于实验性功能。

## 下一步

完整的操作演示见 [Kubernetes 文档](/zh/docs/kubernetes)。已经在使用 Rediacc 的团队，可以更新 CLI，先从 fork 一个命名空间开始。
