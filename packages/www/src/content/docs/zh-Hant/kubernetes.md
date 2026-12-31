---
title: "Kubernetes"
description: "以和 Docker 相同的儲存庫模型執行 Kubernetes：一個儲存庫就是一個命名空間，執行中的叢集可以連同資料一起分叉或搬移。"
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 6
language: zh-Hant
sourceHash: "93422edf05f86ba9"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Kubernetes

Kubernetes 叢集採用與 Docker 儲存庫相同的模型。叢集是一組具名的機器，儲存庫是其中的一個命名空間，分叉可立即複製資料。執行中的叢集（包含資料）可以分叉，也可以經由短暫的切換搬移到同一 Ceph 儲存空間上的其他機器。工作負載會在目的地重新啟動，因此這是一段可量測的切換時間，並非零停機。搬移到另一個 Ceph 儲存空間上的叢集屬於實驗性功能：指令支援，但尚未經過端對端驗證。

叢集執行由 Rediacc 安裝與管理的 [k3s](https://k3s.io/)。

## 概念

| 概念 | Docker 儲存庫 | Kubernetes 儲存庫 |
|---|---|---|
| 執行環境 | 隔離的 Docker 常駐程式 | 叢集中的命名空間 |
| 環境變數 | `DOCKER_HOST` | `KUBECONFIG` |
| 部署方式 | Rediaccfile 中的 `renet compose` | `manifests/` 中的檔案，由 `rdc repo up` 套用 |
| 分叉 | 儲存庫的副本 | 命名空間及其磁碟區的副本 |
| 整個環境的複製 | 不適用 | `rdc cluster fork`、`rdc cluster migrate` |

叢集節點會註冊為一般機器，名稱為 `<cluster>-<pool>-<n>`。狀態和終端機指令不需調整即可用於這些節點。備份到儲存區僅涵蓋 Docker 儲存庫：叢集中的儲存庫不包含在內。

## 在叢集中建立儲存庫

儲存庫的所在位置決定它使用哪一種執行環境，沒有類型旗標。

```bash
rdc repo create orders -m server-1 --size 10G     # Docker repository on a machine
rdc repo create orders --datastore prod --size 10G  # Kubernetes repository: namespace "orders" in cluster "prod"
```

大多數儲存庫指令都接受 Kubernetes 儲存庫，並自行判斷其所在位置：`fork`、`push`、`pull`、`up`、`down`、`resize`、`sync` 以及其他指令。若要直接使用 `kubectl`：

```bash
rdc cluster kubeconfig prod    # fetches and caches the kubeconfig, prints the KUBECONFIG export
```

## 部署到叢集

`rdc repo up` 會將儲存庫 `manifests/` 資料夾中的每個檔案套用到其命名空間，然後執行 Rediaccfile 的 `up()`。子資料夾不會讀取。Rediaccfile 不需要為資訊清單寫任何指令：

```bash
up() { :; }
down() { :; }
```

兩個函式中都會設定 `KUBECONFIG`，但不會設定 `DOCKER_HOST`。含有 `renet compose` 的 Rediaccfile 在叢集上會遭拒絕，因此同一個 Rediaccfile 無法同時用於機器與叢集。Rediacc 不會將 compose 檔案轉換為資訊清單。

## 分叉儲存庫

```bash
rdc repo fork orders --tag joseph
```

這會在同一叢集中建立命名空間 `orders-joseph`，複製每個磁碟區並部署工作負載。有 Cloudflare 權杖時，分叉的 URL 立即可用，使用父儲存庫的萬用字元憑證。分叉一律會複製資料，無論資料多大都只需數秒。URL 的說明請參閱[網路](/zh-Hant/docs/networking)。

## 分叉或搬移整個叢集

整個叢集的操作會作用於整個環境及其中所有儲存庫：

```bash
rdc cluster fork prod --to spare --tag staging   # clone onto another cluster's nodes, parent keeps running
rdc cluster migrate prod --to server-2           # stop, attach the volumes on server-2, start again
rdc cluster rehearse prod --on spare             # fork, bring up, check health, discard
```

副本是當機一致性的，等同於重新開機。叢集分叉預設將寫入保存在暫時的覆疊層（`--writes local`）。傳入 `--writes ceph` 可取得持久保存的副本。分叉的目的地必須是另一個叢集，因為兩個叢集不能共用同一台主機。

## 相關內容

- [Kubernetes 叢集](/zh-Hant/docs/kubernetes-clusters)：宣告、佈建、擴充與建立快照
- [Kubernetes 平台](/zh-Hant/docs/kubernetes-platform)：儲存空間、發行版本、登錄庫與 URL
- [網路](/zh-Hant/docs/networking)
- [架構](/zh-Hant/docs/architecture)
