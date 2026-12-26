---
title: MCP 伺服器設定
description: 透過 Model Context Protocol (MCP) 伺服器，將 AI 代理程式連接到 Rediacc 基礎架構。
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 33
language: zh-Hant
sourceHash: "ecf6d46229043e2b"
---

Model Context Protocol (MCP) 讓 AI 代理程式把 `rdc` 操作當作工具呼叫，而不必輸入 shell 指令。Rediacc 提供兩種 MCP 伺服器，共用同一份工具清單：在使用者機器上執行的本機伺服器，以及為每個代理程式提供一項存取授權的遠端伺服器。

| 伺服器 | 傳輸方式 | 啟動方式 | 工具 |
|---|---|---|---|
| 本機 | stdio | `rdc mcp serve`，由代理程式啟動 | 所有工具 |
| 遠端 | Streamable HTTP | `https://mcp.<region>.rediacc.cloud/g/<grantId>` | 除[僅限本機的工具](/zh-Hant/docs/ai-agents-mcp-tools#local-only-tools)外的所有工具 |

本機伺服器需要已安裝 `rdc`，且至少設定了一台機器。遠端伺服器需要某個設定檔的存取授權。

## 本機伺服器

`rdc mcp serve` 會透過 stdio 啟動 MCP 伺服器。代理程式將它當作子處理程序啟動，每次工具呼叫都以現有的設定檔與 SSH 金鑰執行對應的 `rdc` 指令。呼叫之間不保留任何資料。

### Claude Code

1. 將伺服器加入專案的 `.mcp.json`：

```json
{
  "mcpServers": {
    "rdc": {
      "command": "rdc",
      "args": ["mcp", "serve"]
    }
  }
}
```

2. 若要使用具名設定檔，請在 `args` 附加 `"--config", "production"`。
3. 重新啟動 Claude Code，讓它載入伺服器。

### Cursor

1. 開啟 Settings，接著選 MCP Servers，再選 Add Server。
2. 名稱設為 `rdc`，指令設為 `rdc mcp serve`，傳輸方式設為 stdio。

### 選項

| 選項 | 預設值 | 說明 |
|--------|---------|-------------|
| `--config <name>` | 預設設定檔 | 所有指令使用的具名設定檔 |
| `--timeout <ms>` | `120000` | 指令逾時時間（毫秒） |

超過時限仍在執行的指令會傳回工作代號。代理程式以 `job_wait` 與 `job_logs` 追蹤，直到工作完成。

## 遠端伺服器

每個區域執行一個 MCP 伺服器。每個代理程式連接到一項存取授權的 URL，該授權指定一個設定檔、到期時間與範圍：唯讀旗標、工具允許清單，以及機器和儲存庫的名稱樣式。claude.ai 等互動式用戶端以 OAuth 登入，無介面的代理程式則傳送代理程式 bearer 權杖。認證資訊、權杖有效期限、區域與速率限制請參閱[遠端 MCP 伺服器](/zh-Hant/docs/ai-agents-mcp-remote)。

## 工具

[工具參考](/zh-Hant/docs/ai-agents-mcp-tools)列出每個工具、其說明、是否具破壞性，以及範例對話。

代理程式連線時，伺服器會傳送一段簡短的介紹：什麼是原始儲存庫與分叉、此連線可以做什麼，以及遭到拒絕後該怎麼做。`help` 工具會搜尋所有 `rdc` 指令與英文文件，並回覆確切的命令列指令、執行該指令的工具（若有）以及文件頁面。每個連線都有這個工具，而且它不會變更任何內容。

有些 AI 應用程式會一次載入伺服器的所有工具。對於這類應用程式，請在建立存取授權時選擇**填入 20 個基本工具**。會在需要時查找工具的應用程式，搭配完整清單效果最好。

遭拒絕的呼叫會說明缺少什麼；若有使用者可以處理的事項，也會指出該用的指令或頁面。

## 安全

除非有人在代理程式啟動前選擇開放，且組織政策允許，否則主儲存庫（Grand repo，即原始儲存庫）一律不對代理程式開放。分叉不需要開放設定。

1. 啟動承載伺服器的代理程式之前，先在終端機中匯出開放設定：

```bash
export REDIACC_ALLOW_GRAND_REPO='gitlab'
```

2. 從同一個終端機啟動代理程式。

代理程式在工作階段中途自行設定的變數不算數。各儲存庫的機密可透過 MCP 以摘要形式讀取，但絕不能透過 MCP 寫入：代理程式會將錯誤中 `next.options[].run` 欄位裡的指令轉交給使用者。請參閱 [AI 代理程式的安全與防護機制](/zh-Hant/docs/ai-agents-safety)與[儲存庫機密](/zh-Hant/docs/repositories-secrets)。

代理程式讀取的文字（例如檔案或紀錄）可能含有他人寫入的指示。在分叉中，代理程式可能不經詢問任何人就照做，而分叉包含原始儲存庫資料的副本。若代理程式會讀取來源不可信的檔案，請使用遠端伺服器並搭配唯讀的存取授權。它會拒絕所有變更，代理程式也無法在儲存庫中執行自己的指令，但可以啟動儲存庫本身的健康檢查。

## 相關內容

- [AI 代理程式的安全與防護機制](/zh-Hant/docs/ai-agents-safety)
- [Claude Code 設定指南](/zh-Hant/docs/ai-agents-claude-code)
- [JSON 輸出參考](/zh-Hant/docs/ai-agents-json-output)
