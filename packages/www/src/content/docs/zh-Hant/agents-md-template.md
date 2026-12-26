---
title: "AI 助理適用的 AGENTS.md 範本"
description: "可直接複製貼上的範本，用來設定 Claude Code、Cursor 及其他 AI 程式設計助理，搭配 Rediacc 基礎架構使用。"
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 50
language: zh-Hant
sourceHash: "de1d804c19fe0d7d"
---

AI 程式設計助理常會捏造不存在的 `rdc` 旗標，而且不詢問就無法得知某個儲存庫位於哪台機器。一份簡短的指示檔即可解決這兩個問題。請將下方區塊貼到專案的 `CLAUDE.md`、`.cursorrules`，或工具會讀取的其他檔案中。

## 範本

```markdown
# Rediacc Infrastructure

Self-hosted platform. Each machine runs Docker-based repositories with encrypted, isolated environments.

## CLI Tool: rdc

Install: curl -fsSL https://www.rediacc.com/install.sh | bash

### Key Flags
- --output json (or -o json): machine-readable output
- --yes (or -y): skip confirmations
- --quiet (or -q): suppress informational output
- --fields name,status: limit output keys
- Output is JSON automatically when piped (no terminal)

### JSON Envelope
{"success": true, "command": "...", "data": ..., "errors": null, "warnings": [], "metrics": {"duration_ms": N}}
On error: success is false and errors holds {code, message, retryable, guidance}.
Relay errors[].next.options[].run to the user verbatim.

### Common Operations
rdc machine status <machine> -o json
rdc machine status <machine> --containers -o json
rdc machine health <machine> -o json
rdc repo up <repo>@<machine> --yes
rdc repo down <repo>@<machine> --yes
rdc term connect <repo>@<machine>
rdc term connect <machine> -c "command"
rdc repo sync upload <repo>@<machine> --local ./path
rdc repo sync download <repo>@<machine> --local ./path
rdc --help-all

### Rules
- Use --output json when parsing output
- Use --yes in automated workflows
- Use --dry-run before repo up, repo down and repo delete
- Never run rdc config edit; change one field with rdc config field set --current
- Change a grand (production) repository only when the human exported REDIACC_ALLOW_GRAND_REPO
```

## 自訂

1. 將 `<machine>` 與 `<repo>` 換成實際名稱。
2. 執行 `rdc repo list`，列出儲存庫及其所在機器與 GUID。
3. 執行 `rdc machine status <machine>`，確認可以連到該機器。
4. 執行 `rdc --help-all`，查看所有指令。

## 各工具讀取的位置

| 工具 | 檔案 |
|---|---|
| Claude Code | 專案根目錄的 `CLAUDE.md` |
| Cursor | 專案根目錄的 `.cursorrules` |
| Cline | 系統提示詞或專案指示 |
| Windsurf | 專案根目錄的 `.windsurfrules` |

## 相關內容

- [Claude Code 設定指南](/zh-Hant/docs/ai-agents-claude-code)
- [JSON 輸出參考](/zh-Hant/docs/ai-agents-json-output)
- [AI 代理程式的安全與防護機制](/zh-Hant/docs/ai-agents-safety)
