---
title: "Kubernetes 集群"
description: "用 rdc cluster 声明、置备、扩缩、快照和移除集群。"
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 6.4
language: zh
sourceHash: "cb5828c9e951fc17"
sourceCommit: "a1bc5dcac4aac75431173faecba0f9c5aa26b299"
---

# Kubernetes 集群

集群是私有网络上一组命名的节点池。它先在配置中声明，之后再置备。本页介绍生命周期命令。模型和分叉请参见 [Kubernetes](/zh/docs/kubernetes)。

## 创建集群

1. 声明集群及其节点池。此时尚未置备任何内容：

   ```bash
   rdc cluster create prod --declare-only \
     --provider my-linode \
     --pool ceph:ceph:3 \
     --pool k8s:k8s-server:1 \
     --pool workers:k8s-agent:2
   ```

   节点池规格为 `name:role:count[:size]`。角色包括 `ceph`、`k8s-server`、`k8s-agent` 和 `hyperconverged`。一个集群只有一台控制服务器：即使声明了多台，也只安装第一台。超融合节点同时运行存储和 Kubernetes，需要明确选择启用，因为两者会争用内存。

2. 置备机器，在每台机器上设置 Rediacc 代理并安装组件，先装 Ceph：

   ```bash
   rdc cluster create prod
   ```

云提供商通过 OpenTofu 置备，与 `rdc machine provision` 相同。`--provider kvm` 会创建本地测试集群（参见[实验性虚拟机](/zh/docs/experimental-vms)）。

## 检查和更改集群

```bash
rdc cluster status                          # all clusters
rdc cluster status prod                     # one cluster's configuration
rdc cluster scale prod --pool workers --count 5 # add or remove machines
rdc cluster join <machine> --cluster prod   # adopt an existing machine as an agent node
rdc cluster evict <machine>                 # drain and remove a node
rdc cluster destroy prod                    # tear down members and remove from the config
```

`k8s-agent` 节点池可以就地扩缩。以这种方式扩大节点池目前仅适用于 `--provider kvm`。在云服务商上，请先创建机器，再用 `rdc cluster join` 将其加入。扩大 `ceph` 节点池则直接使用 cephadm。

## 获取 kubeconfig

```bash
rdc cluster kubeconfig prod
```

kubeconfig 会在需要时通过 SSH 获取，并以仅所有者可访问的权限缓存在本地。它从不存储在配置文件中。

## 为集群做快照

```bash
rdc cluster snapshot create prod --snapshot before-upgrade
rdc cluster snapshot list prod
```

快照在同一时刻涵盖每个由 Ceph 支撑的数据存储，并且不会停止任何内容。它是崩溃一致的：如果必须包含某次特定的写入，请先同步它。使用本地后端的数据存储会被列为不在快照范围内。

## 相关内容

- [Kubernetes](/zh/docs/kubernetes)
- [Kubernetes 平台](/zh/docs/kubernetes-platform)
- [机器设置](/zh/docs/setup)
