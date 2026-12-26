---
title: "JSON 輸出參考"
description: "rdc JSON 輸出封套、錯誤欄位、下一步提示與試執行輸出的參考說明。"
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 51
language: zh-Hant
sourceHash: "baed6a002b65c46c"
---

每個 `rdc` 指令都能將結果輸出為單一 JSON 封套，讓指令稿或 AI 代理程式解析固定的結構，而不是文字。當 `rdc` 在沒有終端機的情況下執行（透過管線、在子 shell 中或由代理程式啟動）時，輸出會自動切換為 JSON。加上 `--output json`（或 `-o json`）可強制使用 JSON。

## 封套

```json
{
  "success": true,
  "command": "machine status",
  "data": { "name": "prod-1" },
  "errors": null,
  "warnings": [],
  "metrics": { "duration_ms": 142 }
}
```

| 欄位 | 類型 | 說明 |
|-------|------|-------------|
| `success` | boolean | 指令是否已完成 |
| `command` | string | 完整指令路徑，例如 `repo up` |
| `data` | object、array 或 null | 成功時的資料內容，發生錯誤時為 `null` |
| `errors` | array 或 null | 失敗時的錯誤物件，成功時為 `null` |
| `warnings` | string[] | 非致命的警告 |
| `metrics` | object | 執行的中繼資料，例如 `duration_ms` |

若要減少 Token 用量，可用 `--fields` 只回傳指定的鍵：

```bash
rdc machine status prod-1 --containers -o json --fields name,status,repository
```

## 錯誤

指令失敗時會回傳 `success: false`、`data: null` 以及一個或多個錯誤物件。

| 欄位 | 類型 | 說明 |
|-------|------|-------------|
| `code` | string | 固定不變、機器可讀的代碼，例如 `NOT_FOUND` |
| `message` | string | 供人閱讀的說明 |
| `retryable` | boolean | 重試相同指令是否可能成功 |
| `guidance` | string | 自由文字提示（舊版欄位，建議改用 `next`） |
| `next` | object | 結構化的下一步提示，只有定義了復原方式的錯誤才會出現 |

只有 `NETWORK_ERROR`、`RATE_LIMITED` 和 `API_ERROR` 可以重試；代管 MCP 伺服器的 `REDIACC_RATE_LIMITED` 也可以，但要等待其訊息所指定的秒數。身分驗證、找不到資源與引數無效的錯誤，必須先修正問題。

### MCP 工具呼叫的代碼

MCP 工具結果在 `structuredContent.code` 中帶有相同的錯誤代碼。除了 CLI 規格中的代碼之外，MCP 層還有自己的五個代碼，代管伺服器另外增加 `REDIACC_RATE_LIMITED`。

| 代碼 | 意義 |
|------|---------|
| `REDIACC_GRANT_EXPIRED` | 存取授權已過期。結果中附有 `reauthUrl`，可取得新的存取授權。 |
| `REDIACC_GRANT_REVOKED` | 存取授權已在帳戶中撤銷。 |
| `REDIACC_KEY_ROTATED` | 建立存取授權之後，設定金鑰已輪替，因此存取授權需要重新核准。 |
| `POLICY_DENIED` | 目前的開放設定或組織政策的上限不允許使用該工具。 |
| `NEEDS_CONFIRMATION` | 此呼叫需要使用者確認後才會執行。 |
| `REDIACC_RATE_LIMITED` | 單一存取授權在一分鐘內超過 60 次呼叫，或同時進行超過 5 個呼叫。訊息中會指出需要等待的秒數。 |

執行器在執行會變更設定檔的指令時，也可能回應 `CONFIG_WRITE_UNAVAILABLE`、`CONFIG_WRITE_FAILED` 或 `AUDIT_UNAVAILABLE`；執行器遺失的工作階段則回應 `EXECUTOR_SESSION_UNKNOWN`。請參閱[Proxy 與執行器](/zh-Hant/docs/proxy-and-executor)。

### 結構化的下一步提示

對於 `PRECONDITION_MISMATCH` 之類的錯誤，`next` 會列出可提供給使用者的確切指令。代理程式應原封不動地轉達 `next.options[].run`，絕不可自行編造指令。

```json
{
  "errors": [{
    "code": "PRECONDITION_MISMATCH",
    "message": "--current digest mismatch",
    "next": {
      "summary": "Provide the current value or acknowledge rotation.",
      "options": [
        { "description": "Look at the digest of the current value again, then retry with --current -, which reads the value from stdin",
          "run": "rdc repo secret get mail --key STRIPE_KEY" }
      ]
    }
  }]
}
```

`next.summary` 是一行的決策摘要，`next.options[]` 列出可選擇的做法，每個選項都有 `description` 和 `run` 指令。

### 失敗提示與意見回饋

指令失敗後（用法錯誤以外的任何非零結束代碼），`rdc` 會在 stderr 印出 `Unexpected? rdc feedback report --last`。在 JSON 輸出中，相同的指引會加入 `next.options[]`。用法錯誤以及失敗的 `rdc feedback` 指令不會顯示此提示。設定 `REDIACC_FEEDBACK_HINT=0` 可關閉提示。

`rdc feedback report` 會完整印出即將送出的內容。在傳入 `--yes` 或由人確認之前，不會送出任何資料。

## 試執行

以下指令接受 `--dry-run`，並在 `data` 中以 `"dryRun": true` 回報實際執行時會發生的事：`repo up`、`repo down`、`repo delete`、`repo sync upload` 和 `repo sync download`。其他支援此旗標的指令列於 `rdc <command> --help`。

```bash
rdc repo delete mail@prod-1 --dry-run -o json
```

## 解析封套

```bash
status=$(rdc machine status prod-1 -o json | jq -r '.data.name')
```

```python
import subprocess, json

out = subprocess.run(["rdc", "machine", "status", "prod-1", "-o", "json"],
                     capture_output=True, text=True).stdout
envelope = json.loads(out)
if not envelope["success"]:
    error = envelope["errors"][0]
    print(error["message"], error["retryable"])
```

## 相關內容

- [AI 代理程式的安全與防護機制](/zh-Hant/docs/ai-agents-safety)
- [AI 助理適用的 AGENTS.md 範本](/zh-Hant/docs/agents-md-template)
- [MCP 伺服器設定](/zh-Hant/docs/ai-agents-mcp)
- [遠端 MCP 伺服器](/zh-Hant/docs/ai-agents-mcp-remote)
