---
title: "Kubernetes 平台"
description: "Rediacc 叢集的儲存空間、支援的發行版、映像檔登錄庫、服務 URL 與隨附的第三方軟體。"
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 6.5
language: zh-Hant
sourceHash: "32691f792ec7f091"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Kubernetes 平台

本頁說明 Rediacc 叢集在工作負載之下提供的項目：儲存空間、Kubernetes 發行版、映像檔拉取與服務 URL。指令請參閱 [Kubernetes](/zh-Hant/docs/kubernetes) 與 [Kubernetes 叢集](/zh-Hant/docs/kubernetes-clusters)。

## 儲存空間

每個儲存庫的持久性磁碟區各自獨立分叉，分叉與來源共用未變更的資料，因此幾秒內即可就緒。有兩種後端：

- **Ceph。** 磁碟區是 Ceph 區塊映像檔。Rediacc 在 Kubernetes 之外佈建 Ceph 儲存池，每個叢集與每個分叉都有自己的命名空間以便隔離。Ceph 也作為一般 Docker 儲存庫的後端。
- **本機。** 沒有 Ceph 時，每個磁碟區位於機器的資料儲存區中。

資料儲存區指令請參閱[伺服器參考](/zh-Hant/docs/server-reference-storage)。

## 發行版

| 發行版 | 狀態 |
|---|---|
| k3s | 預設，由 Rediacc 內嵌並安裝。其隨附的 Traefik 與負載平衡器已停用，改用 Rediacc 代理伺服器。 |
| 外部 | 自備 kubeconfig。健康檢查與 kubeconfig 存取可用，生命週期指令會回報不適用。 |

在無法內嵌其狀態的發行版上，叢集分叉與遷移會拒絕執行，並顯示明確的錯誤。

## 映像檔登錄庫

控制節點上可選用提取式（pull-through）快取，以避免上游的速率限制與拉取被拒。它會快取 docker.io、ghcr.io 與 quay.io。點對點鏡像讓節點共享已拉取的映像檔，用 `rdc cluster create --embedded-registry` 啟用。此登錄庫僅為快取，分叉與遷移時，叢集已持有的映像檔會一併帶過去。

## 服務 URL

Kubernetes 儲存庫的 URL 將命名空間放在最左側標籤，叢集放在第二個：

```
{service}--{repo}.{cluster}.{machine}.{base}          repository
{service}--{repo}-{tag}.{cluster}.{machine}.{base}    fork
```

有 Cloudflare 權杖時，一張萬用字元憑證與一筆 DNS 紀錄即可涵蓋整個叢集。命名空間與分叉沿用父儲存庫的萬用字元憑證與 DNS 紀錄，因此分叉的 URL 立即可用。沒有權杖時，每個網址都會取得[自己的憑證](/zh-Hant/docs/networking-tls)。路由器會探索以 `rediacc.*` 值註記的服務，這是 Docker 標籤在 Kubernetes 上的對應做法。請參閱[網路](/zh-Hant/docs/networking)。

## 第三方軟體

Rediacc 隨附數個第三方二進位檔，k3s 是其中之一。印出其版本、授權條款與來源 URL：

```bash
rdc legal credits
rdc legal credits --licenses    # full license texts
```

## 相關內容

- [Kubernetes](/zh-Hant/docs/kubernetes)
- [Kubernetes 叢集](/zh-Hant/docs/kubernetes-clusters)
- [架構](/zh-Hant/docs/architecture)
