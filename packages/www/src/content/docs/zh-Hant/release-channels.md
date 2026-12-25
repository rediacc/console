---
title: "發行通道"
description: "Edge 與 Stable 有何不同，以及該使用哪個通道。"
category: "Concepts"
tags:
  - cli
  - operations
subcategory: platform
order: 2
language: zh-Hant
sourceHash: "ae269d80d87b7991"
---

Rediacc 透過 **Stable** 與 **Edge** 兩個通道發布 CLI 更新。兩者連到同一個產品，因此帳戶、方案與限制在任一通道都完全相同。兩個通道的差別只在於版本多快送達安裝環境。

## 通道比較

| | Stable | Edge |
|---|---|---|
| **部署節奏** | 在 Edge 上觀察 7 天之後 | 每次合併到 main |
| **適用對象** | 正式環境與付費工作負載 | 搶先體驗與評估 |
| **取捨** | 最新功能最多晚 7 天送達 | 程式碼較新、經過的測試較少 |
| **方案、限制、帳戶與資料** | 相同 | 相同 |

Edge 是預設值：除非另外選擇通道，或設定檔中已儲存通道，安裝指令稿與 `rdc update` 都會使用它。正式環境與付費工作負載請選擇 Stable。重大的緊急修正可能不等觀察期就發布到 Stable。

## 版本晉升方式

1. 每次合併到 main，都會立即發布到 Edge。
2. 在 Edge 上滿 7 天後，該版本晉升到 Stable。
3. 重大的緊急修正可以同時送到兩個通道。

因此 Stable 最多落後 Edge 7 天，而觀察期可在問題到達 Stable 之前發現迴歸錯誤。

## 一個產品，兩個通道

不論使用哪個通道，帳戶都位於其資料區域（`eu.rediacc.cloud`、`us.rediacc.cloud` 或 `asia.rediacc.cloud`）。切換通道永遠不會影響帳戶、其資料或訂閱。請參閱[資料區域](/zh-Hant/docs/data-regions)。

## 切換通道

CLI 使用安裝時選擇的通道。各通道的安裝指令、套件管理工具設定與 Docker 標籤，請參閱[安裝](/zh-Hant/docs/installation)。若要切換已安裝的 CLI：

```bash
rdc update --channel edge
rdc update --channel stable
```

## 版本政策

部署環境的根管理員在 **/account/admin/version-policy** 設定服務接受的最舊用戶端版本，因此不必等所有安裝環境都更新，即可淘汰某個版本。每種用戶端類型（CLI、桌面版與網頁版）各有一列。

1. 在**新增政策：**（**Add policy for:**）旁，按標有用戶端類型名稱的**新增**（**Add**），會為尚未有政策的用戶端類型開啟新的一列。
2. **編輯**（**Edit**）可設定**最低版本**（**Min Version**）與**警告版本**（**Warn Version**）。低於最低版本時，服務會拒絕該用戶端；低於警告版本時，會通知用戶端更新。
3. **儲存**（**Save**），或在新的一列中按**新增**（**Add**），會記錄此變更，以及變更的時間與管理員。

## 相關內容

- [安裝](/zh-Hant/docs/installation)
- [資料區域](/zh-Hant/docs/data-regions)
