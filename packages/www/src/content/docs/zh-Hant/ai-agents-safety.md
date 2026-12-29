---
title: AI 代理程式的安全與防護機制
description: >-
  Rediacc 如何防止 AI 程式設計助理洩漏機密、覆寫認證資訊或提升權限：所有介面共用一套判定、
  選擇加入與政策上限，以及雜湊鏈式稽核紀錄。
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 35
language: zh-Hant
sourceHash: "deb45322557afc46"
---

當 Claude Code、Cursor、Gemini CLI、Copilot CLI 或類似的助理操作 `rdc` 時，CLI 會偵測到，並套用比人在鍵盤前操作時更嚴格的規則。即使代理程式想用話術繞過，防護機制依然有效。

## 代理程式能做與不能做的事

- **允許：** 讀取已遮蔽機密的設定（`config show`、`config field get`），以及在只變更公開欄位，或同時提供正確的 `--current` 時執行 `config field set`。
- **拒絕，但有人工替代做法：** 任何 `--reveal`（改用 `--digest`），以及未指定儲存庫的 `term connect <machine>`（先分叉儲存庫，再連接到分叉）。
- **拒絕，沒有例外：** 任何形式的 `config edit`、`config field rotate`、還原設定檔的備份，以及 `vault disable`。變更政策、帳戶伺服器、設定檔儲存區的連結、AI 供應商的位址、雲端供應商模組的來源，或rdc 安裝在機器上之程式的路徑，也同樣拒絕。這些由人在終端機執行。
- **未選擇加入時拒絕：** 變更主儲存庫（Grand repo，正式環境）、變更誰可以登入機器（`config access`、`machine access`），以及叢集或資料儲存區的生命週期操作。

每次拒絕都會寫入[稽核紀錄](/zh-Hant/docs/ai-agents-safety-audit)。代理程式沒有任何途徑可以編輯整份設定檔，因為設定檔帶有每個儲存庫的磁碟金鑰。

## 如何偵測代理程式

如果處理程序的環境中 `REDIACC_AGENT`、`CLAUDECODE`、`GEMINI_CLI` 或 `COPILOT_CLI` 為 `1`，或設定了 `CURSOR_TRACE_ID`，CLI 就會將它視為代理程式。在 Linux 上也會檢查所有父處理程序的環境，因此清除自身變數的代理程式仍會被偵測到。偵測功能無法停用，遠端 MCP 呼叫一律視為代理程式呼叫。

## 一套判定：選擇加入與政策上限

CLI、兩種 MCP 伺服器、`rdc --proxy` 與網頁主控台共用同一套判定，所以拒絕與允許的項目相同。只有兩個條件都成立時，代理程式才能動作。

1. **政策上限。** 組織政策再由團隊政策收窄，決定呼叫者可以使用哪些指令、機器與儲存庫，以及是否允許變更主儲存庫與叢集操作。沒有政策紀錄時，擁有者與管理員可以操作，一般成員不行。透過指令服務時，變更原始應用程式還需要有人針對這一步提供通行密鑰。任何已連接的 AI 都不會進行這種變更，任何無人值守執行的工作也不會。已儲存設定檔的組織政策只有擁有者與管理員能撰寫，團隊管理員也能撰寫該團隊的政策，而本機設定檔可以帶有自己的政策，`rdc` 只允許由人來變更（[安全模型](/zh-Hant/docs/security-model#policy)）。
2. **人的選擇加入。** 在上限之內，由人指定代理程式可以變更的主儲存庫或叢集。
   - **本機代理程式：** 在終端機匯出 `REDIACC_ALLOW_GRAND_REPO`（儲存庫名稱，或 `*`）或 `REDIACC_ALLOW_CLUSTER_OPS`（叢集名稱，或 `*`），再啟動代理程式。代理程式在工作階段中途自行設定的變數不算數。
   - **遠端代理程式：** 選擇加入是存取授權的一部分（[遠端 MCP 伺服器](/zh-Hant/docs/ai-agents-mcp-remote)）。

選擇加入絕不會放寬上限。分叉不需要選擇加入，而 CLI 無法辨識的儲存庫一律視為主儲存庫。

Windows 上的檢查比 Linux 與 macOS 弱。如果 CLI 無法驗證某項選擇加入，就會拒絕它，並說明無法驗證；重新安裝 `rdc` 即可解決。

對主儲存庫的破壞性變更，例如 `repo delete`，仍會先詢問：MCP 用戶端會顯示提示，在 CLI 上則由人加上 `--confirm-grand <repo>` 重新執行指令。

每次拒絕都帶有固定的錯誤代碼，例如 `POLICY_DENIED`、`GRAND_REPO_DENIED` 或 `AGENT_OPT_IN_MISSING`，讓指令稿可以依代碼分支處理（[JSON 輸出](/zh-Hant/docs/ai-agents-json-output)）。

## 行為式防護的限制

這些防護屬於行為層面，不是密碼學上的保證。與設定檔以同一使用者身分執行的代理程式，可以直接讀取和修改該檔案，包括其中的本機政策。若需要以密碼學強制執行，請使用[加密設定檔儲存區](/zh-Hant/docs/config-storage)，其伺服器會拒絕 `--current` 前置條件不符的寫入。

## Rediacc 不會隔離的部分

防護機制保護的是 Rediacc 自身的資源，不包括認證資訊放在儲存庫內的第三方服務。分叉會複製父儲存庫的磁碟，包含 `.env` 檔案。請參閱[機密、遮蔽與分叉](/zh-Hant/docs/ai-agents-safety-secrets#what-rediacc-does-not-isolate)。

## 相關內容

- [AI 代理程式的機密、遮蔽與分叉](/zh-Hant/docs/ai-agents-safety-secrets)
- [AI 代理程式操作的稽核紀錄](/zh-Hant/docs/ai-agents-safety-audit)
- [MCP 伺服器設定](/zh-Hant/docs/ai-agents-mcp)
- [安全模型](/zh-Hant/docs/security-model)
