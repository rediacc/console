---
title: 儲存空間與加密
description: 儲存庫如何以保存在客戶設定檔中的金鑰進行靜態加密、兩種資料儲存區後端，以及 Kubernetes 儲存庫
category: Concepts
tags:
  - repositories
  - storage
subcategory: architecture
order: 0.1
language: zh-Hant
sourceHash: "f5d9b49f65289ae0"
---

# 儲存空間與加密

在兩種儲存後端上，每個儲存庫都以自己的金鑰進行靜態加密，金鑰保存在客戶的設定檔中。儲存庫位於每台機器各自的資料儲存區。本頁說明加密保護哪些內容、兩種資料儲存區後端，以及 Kubernetes 儲存庫。整體設計請參閱[架構](/zh-Hant/docs/architecture)。

儲存庫存放在伺服器的資料儲存區（預設為 `/mnt/rediacc`）。每個儲存庫：

1. 有一組隨機產生的通關密語，稱為磁碟金鑰。
2. 整體加密：應用程式資料、Docker 映像檔與磁碟區都包含在內。
3. 只在掛載期間解鎖，而且只能用自己的磁碟金鑰解鎖。

磁碟金鑰存放在 CLI 設定檔中，**絕不**存放在伺服器上。因此在應用程式停止並鎖定時，沒有磁碟金鑰任何人都無法讀取資料，即使擁有伺服器 root 權限或磁碟副本也不行。應用程式執行期間，擁有伺服器 root 權限的人則可以讀取。啟用自動啟動時，伺服器上會保留一把次要金鑰，讓儲存庫能在開機時掛載。請參閱[開機自動啟動](/zh-Hant/docs/services-autostart)。

## 儲存後端

後端在建立資料儲存區時選定一次。

| 後端 | 資料位置 | 分叉 |
|---|---|---|
| **Local**（預設） | 機器本身磁碟上的資料儲存區 | 不論大小，數秒內即可使用，只有分叉的變更部分才占用額外磁碟空間 |
| **Ceph RBD** | 外部 Ceph 叢集上的映像檔 | 同上，而且可以用 `rdc datastore fork` 一次分叉整個資料儲存區 |

兩種後端的儲存庫模型相同，因此 `repo` 指令、備份與分叉的行為完全一致。使用 Ceph 時，租戶在 Ceph 叢集內彼此隔離。在兩種後端上，每個儲存庫都以自己的金鑰加密。底層的 Ceph 磁碟區不會再次加密。各後端的初始化方式請參閱[機器建置](/zh-Hant/docs/setup)，資料儲存區指令請參閱[伺服器參考](/zh-Hant/docs/server-reference)。

## Kubernetes 儲存庫

一台機器也可以承載**叢集**。叢集是容器，Kubernetes 儲存庫則是其中的一個命名空間。

- 叢集連同其狀態與資料，是以一個整體進行分叉與遷移。
- Kubernetes 儲存庫就是命名空間 `<repo>` 加上其磁碟區。每個儲存庫的持久性磁碟區各自獨立分叉。
- `KUBECONFIG` 的注入方式與 Docker 儲存庫的 `DOCKER_HOST` 相同。

`rdc cluster fork` 會複製整個叢集（包含資料），`rdc cluster migrate` 則將叢集移到使用同一 Ceph 儲存空間的另一台機器，切換時間很短。模型、指令與實測切換時間請參閱 [Kubernetes](/zh-Hant/docs/kubernetes)。

## 相關內容

- [架構](/zh-Hant/docs/architecture)
- [機器建置](/zh-Hant/docs/setup)
- [Kubernetes](/zh-Hant/docs/kubernetes)
