---
title: "限制與配額"
description: "適用於 Rediacc 儲存庫、服務、網路與儲存空間的限制、上限與配額參考。"
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99
language: zh-Hant
sourceHash: "086b080b3a432228"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
---

# 限制與配額

本頁彙整影響部署的各項限制。其中三項是固定上限，不會隨硬體改變：每個儲存庫 61 個服務、Linux 核心最低版本 6.1，以及 Let's Encrypt 對每個網域的憑證數量上限。其他限制都是彈性的，會隨機器規格提高。依方案而定的數字（儲存庫大小、使用者、儲存庫數量、代管的備份儲存空間）請見[定價頁面](/zh-Hant/pricing)。

## 每個儲存庫的服務數量

一個儲存庫最多可同時執行 **61 個服務**。每個服務有自己的私有 IP 位址，而一個儲存庫的位址區塊可容納 61 個位置。達到上限通常表示架構需要調整：請將附屬容器（sidecar）和監控代理程式移到另一個儲存庫，或減少獨立處理程序的數量。

## 儲存庫與分叉

每台機器的儲存庫數量沒有固定上限，由磁碟、RAM 和 CPU 決定：

| 資源 | 影響 |
|---|---|
| 磁碟 | 每個儲存庫都經過加密並存放在資料儲存區的儲存池中，所有儲存庫都必須放得下 |
| RAM | 每個執行中的儲存庫都會啟動自己的 Docker 常駐程式與容器 |
| CPU | 同時啟動、備份與分叉會增加暫時性的負載 |

配備 32 GB RAM 和 500 GB 儲存空間的機器，通常可執行 100 個以上的儲存庫。分叉同樣沒有限制。分叉與來源共用未變更的資料，擁有自己的位址和 Docker 常駐程式，只有建立之後寫入的資料才佔用磁碟。

## 資料儲存區與儲存庫大小

資料儲存區是在機器建置時建立的固定大小儲存池，永遠不會自行擴大。

- 建議最小值為 50 GB，最大值為磁碟容量。
- 需要手動[擴大儲存池](/zh-Hant/docs/setup-datastore#grow-a-datastore)。機器建置時建立的儲存池在使用中擴大，附加的本機儲存池需離線擴大。
- 儲存池需要 **Linux 核心 6.1 或更新版本**。

每個儲存庫在建立時設定最大容量，預設為 10 GB。可用 `rdc repo resize` 手動變更，或設定[自動容量政策](/zh-Hant/docs/repositories-storage#automatic-size-policy)，讓機器在線上擴充到明確指定的上限。只有儲存庫會自動擴大，儲存池不會。儲存庫只佔用實際寫入的空間，[`repo trim`](/zh-Hant/docs/repositories-storage#reclaim-space-with-trim) 會將釋放出的空間歸還給儲存池。各儲存庫的配額總和可能超過儲存池容量，因此請留意[儲存空間健康狀態報告](/zh-Hant/docs/monitoring#storage-health)。

## CLI

| 限制 | 數值 |
|---|---|
| 每台機器同時執行的 `rdc` 指令 | 無限制，每個指令各自開啟 SSH 連線 |
| 儲存庫平行啟動數（`repo up --all`） | 預設 3，可用 `--concurrency` 設定 |
| `rdc` 工作階段長度 | 沒有逾時限制 |

## 相關內容

- [連接埠、路由與憑證](/zh-Hant/docs/limits-networking)
- [備份限制與配額](/zh-Hant/docs/limits-backups)
- [支援的系統與檢查點限制](/zh-Hant/docs/limits-platform)
- [系統需求](/zh-Hant/docs/requirements)
