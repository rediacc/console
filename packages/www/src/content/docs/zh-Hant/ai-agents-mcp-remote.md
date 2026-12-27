---
title: 遠端 MCP 伺服器
description: "電腦上不必安裝任何東西即可連接 claude.ai：遠端 MCP 伺服器、登入方式、存取授權允許的操作、權杖效期、區域與各項限制。"
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 34
language: zh-Hant
sourceHash: "a0e812b1aae9361e"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

若要連接 claude.ai 或類似的 AI 應用程式，請在入口網站建立存取授權，將其 URL 提供給應用程式，然後登入。電腦上不需要安裝任何東西。透過遠端 MCP 伺服器，代理程式的機器上不必安裝 `rdc`，就能存取一個設定檔。每個代理程式連接到某項存取授權的 URL：`https://mcp.<region>.rediacc.cloud/g/<grantId>`。該存取授權指定一個設定檔、到期時間與範圍：唯讀旗標、工具允許清單，以及機器與儲存庫的名稱樣式。工具呼叫在組織的執行器上執行。由 Rediacc 代管的執行器在其工作記憶體中開啟存取授權中的機器與儲存庫及其機密，以及設定檔的 SSH 金鑰與設定。它可以在兩次呼叫之間讓它們保持開啟，直到存取授權結束（[詳情](/zh-Hant/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)）。

## 連接代理程式

1. 在帳戶入口網站為該設定檔建立存取授權，並複製其 URL。
2. 將 URL 加入 MCP 用戶端。
3. 在用戶端要求時登入（OAuth），或傳送該存取授權的代理程式 Bearer 權杖。

兩種認證資訊形式都能識別存取授權。URL 中的授權 ID 只用來指明是哪一項授權，不能當作認證資訊。

| 形式 | 用途 | 傳送方式 |
|---|---|---|
| OAuth 存取權杖 | 互動式用戶端，例如 claude.ai | `Authorization: Bearer <token>` |
| 代理程式 Bearer `rmcp_<grantId>.<secret>` | 無介面代理程式 | `Authorization: Bearer` 或 `x-api-key` |

放在查詢字串中的認證資訊會以 400 拒絕。OAuth 權杖若缺少、已過期或是為其他存取授權核發，會收到 401，並附上指向該授權受保護資源文件的 `WWW-Authenticate` 標頭，讓用戶端換發權杖或重新登入。不明的授權、錯誤的密鑰，以及其他授權的 Bearer，一律只收到不含其他資訊的 401。

## OAuth

此伺服器是採用 PKCE（僅限 S256）的 OAuth 2.1 授權伺服器。用戶端透過 Client ID Metadata Document 或動態用戶端註冊來註冊。探索程序從 `/.well-known/oauth-authorization-server` 開始，各存取授權則另有 `/.well-known/oauth-protected-resource/g/<grantId>`。

用戶端會傳送 `resource=https://mcp.<region>.rediacc.cloud/g/<grantId>`。授權程序只會為 resource 指定的存取授權完成，權杖也只在該授權的 URL 有效。

| 權杖 | 效期 |
|---|---|
| 存取權杖 | 1 小時與存取授權剩餘時間，取較短者 |
| 更新權杖 | 30 天與存取授權剩餘時間，取較短者 |

權杖的效期絕不超過其存取授權。更新權杖會輪替，同一個更新權杖使用兩次，該授權的 OAuth 工作階段即被撤銷。

## 範圍

一項存取授權只服務它指定的那一個設定檔。指定其他設定檔的工具呼叫，會在任何動作執行前以 `REDIACC_GRANT_SCOPE` 拒絕。擁有多個設定檔的使用者，需要為每個設定檔各授權一次。允許清單以外的工具，或唯讀授權下的寫入工具，不會出現在工具清單中，呼叫時也會被拒絕。

即使代理程式可以操作原始應用程式，每一項變更仍需要經過同意。它會向建立存取授權的人顯示連結和代碼，由該人員用通行密鑰核准那一道確切的指令。對副本的變更不需要同意。

刪除原始應用程式需要更多步驟。建立存取授權時，可以勾選允許代理程式向自己要求刪除。之後每一次，該人員都會看到專屬的頁面，用自己的通行密鑰確認，並輸入應用程式名稱。刪除後，應用程式會立即停止，機器至少會保留其磁碟七天。在那之前，`rdc repo undelete` 可將它找回，`rdc repo up` 可啟動它；入口網站中其機器的頁面會在「已刪除」下列出它。之後只能靠備份找回，前提是有備份。未勾選此項的存取授權絕不會刪除原始應用程式，組織也可以對所有成員禁止此功能。在自架伺服器上沒有這個勾選項，任何已連接的代理程式都不會刪除原始應用程式。

## 區域

授權 ID 以其區域開頭，例如 `eu_`。若向其他區域的伺服器要求該授權，會回覆 421 與正確的 URL：

```json
{
  "code": "REDIACC_WRONG_REGION",
  "message": "This grant lives in the us region. Use https://mcp.us.rediacc.cloud/g/us_...",
  "region": "us",
  "mcpUrl": "https://mcp.us.rediacc.cloud/g/us_..."
}
```

## 過期的存取授權與限制

已過期、已撤銷，或因設定金鑰輪替而失去金鑰的存取授權，仍會回應 `initialize` 與工具清單。之後每次工具呼叫會傳回 `REDIACC_GRANT_EXPIRED`、`REDIACC_GRANT_REVOKED` 或 `REDIACC_KEY_ROTATED`，並附上 `reauthUrl`，使用者開啟它即可重新授權。

每項存取授權允許每分鐘 60 次呼叫、同時進行 5 個呼叫。超過任一限制的呼叫會傳回 `REDIACC_RATE_LIMITED` 與 `retryAfterSeconds`。

## 相關內容

- [MCP 伺服器設定](/zh-Hant/docs/ai-agents-mcp)
- [工具參考](/zh-Hant/docs/ai-agents-mcp-tools)
- [AI 代理程式的安全與防護機制](/zh-Hant/docs/ai-agents-safety)
