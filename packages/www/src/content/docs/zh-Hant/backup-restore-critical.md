---
title: "關鍵層級備份"
description: "為最多只能遺失幾分鐘而非一天資料的儲存庫宣告保護目標，用掛鉤讓應用程式靜止，並調整區塊大小。"
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.6
language: zh-Hant
sourceHash: "ee55e3ed023ec27a"
---

# 關鍵層級備份

最多只能遺失幾分鐘而非一天資料的儲存庫，可以宣告保護目標。之後快照會以較短的間隔執行，只上傳變更的區塊，並由帳戶監看該目標。

## 宣告目標

```bash
rdc backup churn mail --samples 12 --interval 5m
rdc backup strategy set nightly-hot --repo-rpo mail=15m
rdc backup strategy set nightly-hot --rpo 15m
```

1. 用 `rdc backup churn` 測量儲存庫的變動量。結果會提供預估值與區塊大小建議。
2. 用 `--repo-rpo <repo>=<duration>` 為單一儲存庫宣告目標，或用 `--rpo <duration>` 為策略涵蓋的每個儲存庫宣告（至少 `5m`，`none` 表示清除）。
3. 閱讀指令印出的每月費用估算。尚未測量的儲存庫會被拒絕，直到執行過 `churn`，或傳入 `--no-estimate`。`--dry-run` 只顯示變更內容而不寫入。

目標是資料遺失的時間窗：從還原能帶回的最後一次變更，到故障發生之間的時間，包含上傳時間。即使快照成功，只要執行完成時間晚於目標，就算未達標。`rdc machine health` 會在目標旁顯示實際達到的數值。

沒有變更的儲存庫會記錄一次 `unchanged` 執行，而不是產生新快照。每次執行都有期限，卡住的執行會被終止並計為未達標。同一台機器上的儲存庫共用一個執行名額。

## 未達標警示

設有目標的串流，在下一次執行逾時未完成，或最近三次執行都未達標時，會送出自己的警示，但每個串流每 6 小時最多一次。警示會列出目標、實際達到的數值與原因。偵測每小時執行一次，因此警示可能比未達標晚最多一小時。沒有目標的串流仍只列入每日摘要。

## 備份前掛鉤

儲存庫可以用兩個選用的 Rediaccfile 函式，在凍結前後讓應用程式靜止。

```bash
backup_prepare() { docker exec db psql -c "CHECKPOINT"; }
backup_finish()  { :; }
```

熱備份執行時，先執行 `backup_prepare`，接著凍結檔案系統，之後一定會執行 `backup_finish`，即使 prepare 失敗也一樣。上傳要等 `backup_finish` 返回後才開始，因此上傳期間應用程式不會停在靜止狀態。每個函式預設 30 秒逾時（最多 300 秒），超過即被終止。使用掛鉤的快照記錄為 `app-quiesced`，未使用的記錄為 `crash-consistent`。冷備份執行一律不使用掛鉤。

掛鉤是儲存庫內的程式碼，執行時不帶備份認證資訊。掛鉤失敗或逾時會被記錄並回報；finish 逾時會立即發出警示，因為應用程式可能仍處於靜止狀態。

## 區塊大小

預設區塊為 4 MiB。寫入小而分散的儲存庫（例如郵件儲存區），使用 1 MiB 時上傳的位元組少很多；大量集中寫入的情況，區塊縮小則沒有好處。`rdc backup churn` 會建議大小，`--repo-cell-size mail=1M` 則在 `strategy set` 時套用。

變更區塊大小會讓儲存庫重新建立基底：每個區塊都重新上傳，在保留政策清掉舊鏈之前都計為使用中的資料收費，而且舊格線上的分叉不再能去除重複資料。排程執行絕不會自行變更格線。會讓映像檔切成超過 262,144 個區塊的大小一律拒絕。

## 相關內容

- [備份保留期限與儲存空間](/zh-Hant/docs/backup-restore-retention)
- [排程備份](/zh-Hant/docs/backup-restore-schedules)
- [驗證與修復備份](/zh-Hant/docs/backup-restore-verify)
