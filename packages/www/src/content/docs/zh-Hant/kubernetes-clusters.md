---
title: "Kubernetes 叢集"
description: "使用 rdc cluster 宣告、佈建、擴縮、建立快照及移除叢集。"
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 6.4
language: zh-Hant
sourceHash: "cb5828c9e951fc17"
---

# Kubernetes 叢集

叢集是私有網路上一組具名的節點集區。先在設定檔中宣告，之後再佈建。本頁說明叢集生命週期的指令。模型與分叉請參閱 [Kubernetes](/zh-Hant/docs/kubernetes)。

## 建立叢集

1. 宣告叢集及其集區。此時尚未佈建任何東西：

   ```bash
   rdc cluster create prod --declare-only \
     --provider my-linode \
     --pool ceph:ceph:3 \
     --pool k8s:k8s-server:1 \
     --pool workers:k8s-agent:2
   ```

   集區規格的格式為 `name:role:count[:size]`。角色有 `ceph`、`k8s-server`、`k8s-agent` 與 `hyperconverged`。一個叢集只有一台控制伺服器：若宣告了多台，只會安裝第一台。超融合節點同時執行儲存與 Kubernetes，由於兩者會爭用記憶體，必須明確指定才會啟用。

2. 佈建機器、在每台機器上安裝並設定 Rediacc 代理程式，再安裝元件，其中 Ceph 最先安裝：

   ```bash
   rdc cluster create prod
   ```

雲端供應商透過 OpenTofu 佈建，方式與 `rdc machine provision` 相同。`--provider kvm` 會建立本機測試叢集（請參閱[實驗用虛擬機器](/zh-Hant/docs/experimental-vms)）。

## 查看與變更叢集

```bash
rdc cluster status                          # all clusters
rdc cluster status prod                     # one cluster's configuration
rdc cluster scale prod --pool workers --count 5 # add or remove machines
rdc cluster join <machine> --cluster prod   # adopt an existing machine as an agent node
rdc cluster evict <machine>                 # drain and remove a node
rdc cluster destroy prod                    # tear down members and remove from the config
```

`k8s-agent` 集區可直接擴縮。以這種方式擴充集區，目前僅適用於 `--provider kvm`。在雲端供應商上，請先建立機器，再以 `rdc cluster join` 加入。擴充 `ceph` 集區則需直接使用 cephadm。

## 取得 kubeconfig

```bash
rdc cluster kubeconfig prod
```

kubeconfig 在需要時透過 SSH 取得，並以僅擁有者可存取的權限快取在本機。它絕不儲存在設定檔中。

## 建立叢集快照

```bash
rdc cluster snapshot create prod --snapshot before-upgrade
rdc cluster snapshot list prod
```

快照在同一瞬間涵蓋所有以 Ceph 為後端的資料儲存區，且不停止任何服務。它是當機一致（crash-consistent）的：如果某筆特定寫入必須包含在內，請先將它同步寫入磁碟。使用本機後端的資料儲存區會列為不在快照範圍內。

## 相關內容

- [Kubernetes](/zh-Hant/docs/kubernetes)
- [Kubernetes 平台](/zh-Hant/docs/kubernetes-platform)
- [機器建置](/zh-Hant/docs/setup)
