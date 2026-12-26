---
title: AI 代理程式整合概觀
description: "Claude Code、Cursor 與 Cline 如何透過 rdc 管理 Rediacc 基礎架構：JSON 輸出、代理程式自我查詢與安全防護機制。"
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 30
language: zh-Hant
sourceHash: "4c3c7484defc7ea3"
---

老實說，`rdc` 從設計上就認得代理程式。Claude Code、Cursor、Cline：任何在子 shell 中呼叫 `rdc` 的 AI 助理，都會得到結構化的 JSON 輸出、機器可讀的錯誤，以及讓它自主管理 Rediacc 基礎架構時您會想要的防護機制。以下說明整合的運作方式。

## 為什麼是自架加上 AI 代理程式

Rediacc 的架構很適合代理程式：

- **CLI 優先**：每項操作都是一個 `rdc` 指令，不需要圖形介面
- **以 SSH 為基礎**：代理程式在訓練資料中最熟悉的通訊協定
- **JSON 輸出**：所有指令都支援 `--output json`，並使用一致的封套格式
- **Docker 隔離**：每個儲存庫都有自己的常駐程式與網路命名空間
- **可寫成指令稿**：`--yes` 略過確認，`--dry-run` 預覽破壞性操作

## 整合方式

### 1. AGENTS.md / CLAUDE.md 範本

最快的入門方式。將我們的 [AGENTS.md 範本](/zh-Hant/docs/agents-md-template)複製到您的專案根目錄：

- Claude Code 使用 `CLAUDE.md`
- Cursor 使用 `.cursorrules`
- Windsurf 使用 `.windsurfrules`

放進去之後，代理程式就有完整的指令參考、架構背景，以及不必猜測就能工作所需的慣例。

### 2. JSON 輸出管線

代理程式在子 shell 中呼叫 `rdc` 時，輸出會自動切換為 JSON（偵測到非 TTY）。每個 JSON 回應都使用一致的封套格式：

```json
{
  "success": true,
  "command": "machine query",
  "data": { ... },
  "errors": null,
  "warnings": [],
  "metrics": { "duration_ms": 42 }
}
```

錯誤回應包含 `retryable` 與 `guidance` 欄位：

```json
{
  "success": false,
  "errors": [{
    "code": "NOT_FOUND",
    "message": "Machine \"prod-2\" not found",
    "retryable": false,
    "guidance": "Verify the resource name with \"rdc machine status\" or \"rdc repo list\""
  }]
}
```

## 代理程式常用旗標

| 旗標 | 用途 |
|------|---------|
| `--output json` / `-o json` | 機器可讀的 JSON 輸出 |
| `--yes` / `-y` | 略過互動式確認 |
| `--quiet` / `-q` | 不顯示 stderr 的資訊訊息 |
| `--fields name,status` | 只輸出指定欄位 |
| `--dry-run` | 預覽破壞性操作而不執行 |

## 安全與防護機制

請注意，CLI 對待代理程式的方式，和對待坐在終端機前的人並不相同。敏感操作需要提出目前狀態的證明（`--current` 旗標），整份設定檔的編輯一律拒絕，沒有例外，每次拒絕都寫入稽核紀錄。[AI 代理程式的安全與防護機制](/zh-Hant/docs/ai-agents-safety)參考頁面涵蓋完整的防火牆表、知識閘門模型、選擇加入與政策上限必須同時成立的規則，以及雜湊鏈式稽核紀錄。

## 後續步驟

- [AI 代理程式的安全與防護機制](/zh-Hant/docs/ai-agents-safety)：代理程式能做與不能做的事、知識閘門、稽核紀錄
- [Claude Code 設定指南](/zh-Hant/docs/ai-agents-claude-code)：逐步設定 Claude Code
- [Cursor 設定指南](/zh-Hant/docs/ai-agents-cursor)：Cursor IDE 整合
- [JSON 輸出參考](/zh-Hant/docs/ai-agents-json-output)：完整的 JSON 輸出說明
- [AGENTS.md 範本](/zh-Hant/docs/agents-md-template)：可直接複製貼上的代理程式設定範本
