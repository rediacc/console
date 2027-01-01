---
title: "事件應變：調查、宣告與保全證據"
description: "對儲存庫或機器開啟調查、驗證證據、宣告事件以凍結證據並啟動 24 小時與 72 小時的時限，再用 rdc 匯出。"
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 10
language: zh-Hant
sourceHash: "6d60d39c552007d6"
---

# 事件應變

本流程適用於客戶自有儲存庫內部發生的事件。它讀取[鑑識](/zh-Hant/docs/forensics)中描述的紀錄。在 Rediacc 代管的帳戶上，這些紀錄規劃中，尚未提供。Rediacc 自身系統的事件則依[資安事件應變](/zh-Hant/docs/security-incident-response)處理。

## 存取權限

調查需要付費方案以及擁有者或管理員角色。開啟調查需要近期重新驗證過身分，之後調查會保持開啟 60 分鐘。每次檢視都會留下稽核紀錄。Rediacc 支援人員只有在客戶給予存取授權時才能看到資料，存取授權最長 7 天，可隨時撤銷。

CLI 讀取需要 `forensics:read` 範圍，宣告與結案需要 `incident:manage`。擁有者與管理員在入口網站完成提升權限的瀏覽器核准後，即取得這兩項範圍。

## 查看時間軸

入口網站中的**調查**會先請您選擇應用程式或伺服器，以及時間。清單會標示出尚未傳送任何紀錄的項目。應用程式頁面和伺服器頁面都有一個**調查**按鈕，可直接前往其時間軸。

「調查」頁面將一個儲存庫或機器的稽核事件、執行紀錄、網路流量、檔案開啟與異常合併為時間軸，時段最長 31 天。沒有證據的區間會顯示為缺口列，列出機器名稱與原因。相同資料也可透過 CLI 取得：

```bash
rdc repo flows mail --since 24h
rdc repo opens mail --since 2026-11-20T00:00:00Z --until 2026-11-21T00:00:00Z
```

`--since` 與 `--until` 接受 ISO 8601 時間點，或自現在往前推算的時間長度，例如 `90m`、`24h` 或 `7d`。預設時段為最近 24 小時。

## 驗證證據

**驗證證據**會在瀏覽器中重新計算該時段的雜湊鏈，並列出每個缺口與竄改。超過 2 GiB 的證據對瀏覽器而言太大，請改從目錄驗證：

```bash
rdc forensics verify --dir ./incident-evidence
rdc forensics verify --dir ./incident-evidence --machine-key web-1=<public-key-hex>
```

指令發現缺口或竄改時，結束代碼為 `1`。`--machine-key` 提供目錄以外來源的 64 字元機器金鑰，可重複指定。

## 宣告事件

宣告會凍結證據：系統記錄事件及其時段、宣告人與知悉時間，保全該時段使其不被移除，將儲存庫分叉為標記 `incident-<id>` 的快照，並將擷取層級切換為 `full`。

```bash
rdc incident declare mail
rdc incident declare mail --since 48h --aware-at 2026-11-20T09:30:00Z
rdc incident status
```

三個時限自知悉時間起算。知悉時間可以設為早於宣告時間，但絕不能晚於宣告時間：

| 時限 | 期限 |
|---|---|
| 早期預警 | 知悉後 24 小時 |
| 通報 | 知悉後 72 小時 |
| 最終報告 | 通報後一個曆月 |

`rdc incident status [id]` 將每個時限顯示為待處理、6 小時內到期、逾期或已完成。

若某個機器步驟失敗，紀錄仍會保留，指令以 `1` 結束，並列出只重新執行失敗步驟的指令：

```bash
rdc incident declare mail --resume <id>
```

`--resume` 保留原本的時段與知悉時間，因此不可搭配 `--since`、`--until` 與 `--aware-at`。

## 匯出證據

```bash
rdc incident export <id> --out ./incident-evidence
```

匯出內容包含事件紀錄、時間軸與原始證據檔案。匯出過程中會驗證雜湊鏈，結果寫入 `verification.json`。若證據顯示缺口或竄改，指令以 `1` 結束。加上 `--stage` 時，則改為寫出已簽署的報告（[事件報告](/zh-Hant/docs/incident-reports)）。

## 結案

```bash
rdc incident close <id>
```

證據保全在結案 30 天後結束。

## 相關內容

- [鑑識](/zh-Hant/docs/forensics)
- [事件報告](/zh-Hant/docs/incident-reports)
- [資安事件應變](/zh-Hant/docs/security-incident-response)
