---
title: 工作、票證與輪詢
description: 機器層指令如何以工作形式執行、用戶端如何重新連接，以及後續步驟的處理方式
category: Concepts
tags:
  - cli
  - operations
subcategory: architecture
order: 4.2
language: zh-Hant
sourceHash: "5d54f2b562339fb8"
---

# 工作、票證與輪詢

每個機器層指令都在機器上以工作（job）的形式執行。連線中斷絕不會停止工作，任何用戶端都能以工作 ID 重新接手。執行模型請參閱 [Proxy 與執行器](/zh-Hant/docs/proxy-and-executor)。

## 連接時段

執行器會串流傳送工作的事件，最長 20 秒；沒有事件時，每 10 秒傳送一次心跳訊號。

- 在此時段內完成的工作，會在同一個請求中傳回結果。
- 較長的工作會先輸出一行，指出機器與任何重疊的工作，然後傳回 `state: running` 與工作 ID。

之後用戶端從最後看到的那一行之後輪詢事件，回應為空時逐步拉長間隔，並可取消工作。這兩種呼叫套用與啟動該工作的指令相同的政策。

## 從 CLI 管理工作

每次執行都會在 CLI 的設定目錄中寫入一張票證（ticket）。

```bash
rdc job list
rdc job status <job-id>
rdc job logs <job-id> --follow
rdc job wait <job-id>
rdc job cancel <job-id>
rdc job gc -m <machine>
```

`job wait` 以工作的結束代碼結束。若工作成功，但某個後續步驟失敗或仍待處理，則指令以 1 結束。在追蹤（follow）期間按 Ctrl-C 只會中斷連接，不會取消工作。

## 後續步驟

工作完成後要做的事，例如將結果記錄到設定檔或輸出清單，是記錄在票證與機器上的**步驟**。一個步驟只執行一次，由最先看到工作完成的一方執行：指令本身、`rdc job wait`、下一個指令輸出的通知，或執行器的輪詢。

- 成功步驟只在工作成功時執行。失敗步驟（例如回復）只在工作失敗或被取消時執行。
- 在連接時段內完成的工作，即使用戶端已中斷連線，也會完成其步驟。
- 步驟只為啟動該工作的設定檔執行。其他設定檔會顯示 `N steps pending for config <name>`。
- 下一個指令的通知最多用 20 秒執行待處理步驟，且僅限互動式文字模式。在 `-o json`、`-q` 或 MCP 之下不執行任何步驟，並在 stderr 輸出 `steps pending: rdc job wait <id>`。
- 在所屬指令結束之後才執行的步驟，如果它所針對的對象此後已有變更，就不做任何事。永久刪除任何東西之前，它會詢問終端機前的人；當沒有人能夠回答時，它不會刪除，並指出需要執行的指令。
- 步驟等待期間，服務持續執行，但下列項目會延後：DNS 名稱、憑證同步、`repo up` 之後的 URL 清單，分叉、遷移或還原的備份排程，以及下一次推送的基準紀錄。`rdc job list` 會顯示 `steps pending`。

## 重疊的工作

如果啟動的工作與同一儲存庫或機器上進行中的工作重疊，會輸出警告，並附上連接到該工作的指令。當重疊政策拒絕啟動時，指令以 15（`BUSY`）結束，拒絕訊息會列出重疊的工作。

## 不屬於工作的指令

互動式指令（`term connect`、`repo tunnel`、`vscode connect`、`repo exec -i`、`repo logs -f`）、用戶端傳輸（`repo sync upload`、`download` 與 `status`，`backup upload` 與 `download`）、`job` 指令、`serve`、`cluster kubeconfig` 以及 `machine access push` 都不以工作形式執行。`machine provision` 與 `deprovision` 的本機 OpenTofu 部分在用戶端執行。其他所有機器層指令都是工作。

## 保留期限

| 工作 | 保留時間 |
|---|---|
| 已完成的唯讀工作 | 1 小時 |
| 其他任何已完成的工作 | 7 天 |
| 有未認領步驟的工作 | 7 天 |
| 執行中的工作 | 絕不回收 |

暫存區最多保存 2000 個已完成的工作與 256 MiB，由最舊的開始清除，並略過有未認領步驟的工作。回收在工作啟動時執行，每小時最多一次。

## 相關內容

- [Proxy 與執行器](/zh-Hant/docs/proxy-and-executor)
- [網頁主控台](/zh-Hant/docs/web-console)
- [執行器存取與機器通行憑證](/zh-Hant/docs/proxy-and-executor-access)
