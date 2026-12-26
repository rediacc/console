---
title: AI 代理程式操作的稽核紀錄
description: 讀取並驗證本機的防竄改稽核紀錄，其中記載透過 rdc 進行的每一次設定變更、拒絕與顯示機密。
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 37
language: zh-Hant
sourceHash: "e4ad9668090b51c9"
---

透過 `rdc` 進行的每一次設定變更、每一次拒絕以及每一次 `--reveal` 授予，都會在本機稽核紀錄中寫入一行。每一行都帶有前一行的雜湊值，因此編輯或刪除任何一行，都會使之後所有行的鏈結斷裂。紀錄從不包含機密值，因此可以放心交給安全審查人員，或附在錯誤報告中。這條鏈有其限制：紀錄是執行 `rdc` 的電腦上的一個檔案，因此控制該電腦的人仍可能替換整個檔案。

## 每一行記錄什麼

每一行都是 JSON，包含時間、執行者（`human`，或 `agent` 加上用來辨識它的訊號）、指令、涉及的設定路徑、結果，以及前一行的雜湊值。結果為 `ok`、`refused`（附原因）或 `reveal_granted`。

```jsonl
{"ts":"2026-04-21T10:02:51.114Z","actor":{"kind":"agent","agentSignals":["CLAUDECODE"]},"command":"config edit","paths":[],"outcome":"refused","reason":"agent environment","prevHash":"sha256:abc1..."}
```

紀錄存放在使用者的 Rediacc 設定目錄中，只有該使用者能讀取，並在達到 10 MB 時輪替。對於使用加密設定檔儲存區的組織，伺服器會另外依組織與日期保存第二條鏈。

## 讀取紀錄

1. 列出最近的項目：`rdc config audit log --since 24h`。
2. 依路徑縮小範圍：`rdc config audit log --path '/credentials/*'`。
3. 只顯示代理程式的操作：`rdc config audit log --actor agent`。
4. 即時追蹤新項目：`rdc config audit tail`（按 Ctrl+C 停止）。

## 驗證鏈結

執行 `rdc config audit verify`。它會回報鏈結在 N 個項目中完整無缺，或指出檔案遭編輯或損毀的第一行。

## 紀錄中絕不包含的內容

- 明文的機密值、通關密語、權杖與 SSH 金鑰。
- `--current` 檢查失敗時的舊值與新值。只會出現 8 個字元的摘要前綴。

## 相關內容

- [AI 代理程式的安全與防護機制](/zh-Hant/docs/ai-agents-safety)
- [AI 代理程式的機密、遮蔽與分叉](/zh-Hant/docs/ai-agents-safety-secrets)
- [安全模型](/zh-Hant/docs/security-model)
