---
title: Claude Code 設定指南
description: 逐步設定 Claude Code，讓它自主管理 Rediacc 基礎架構。
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 31
language: zh-Hant
sourceHash: "3202010b720b586d"
---

Claude Code 透過 `rdc` CLI 操作 Rediacc。只要一個專案檔案，就能把指令與規則一次交給它；CLI 會辨識出 Claude Code 是代理程式，並套用[代理程式防護機制](/zh-Hant/docs/ai-agents-safety)：敏感的變更需要 `--current`，`rdc config edit` 會被拒絕，主儲存庫（Grand repo）除非由人明確開放，否則保持關閉。

## 設定步驟

1. 安裝 CLI：`curl -fsSL https://www.rediacc.com/install.sh | bash`。
2. 將 [AGENTS.md 範本](/zh-Hant/docs/agents-md-template)複製到專案根目錄，並命名為 `CLAUDE.md`。
3. 在專案目錄中啟動 Claude Code。它會在啟動時讀取 `CLAUDE.md`，並保留為背景資訊。

最精簡的 `CLAUDE.md` 需要常用操作與三條規則：

```markdown
# Rediacc Infrastructure

## CLI Tool: rdc
- Status: rdc machine status <machine> -o json
- Containers: rdc machine status <machine> --containers -o json
- Health: rdc machine health <machine> -o json
- Deploy: rdc repo up <repo>@<machine> --yes
- Shell: rdc term connect <repo>@<machine>

## Rules
- Use --output json when parsing output
- Use --yes for automated confirmations
- Use --dry-run before destructive operations
```

## 預先授權唯讀指令

Claude Code 執行 `rdc` 之前會先徵求許可。若要讓唯讀檢查不再詢問，請在 Claude Code 的設定中允許以下模式：

- `rdc machine status *`
- `rdc machine health *`
- `rdc repo list`

不要把 `rdc repo up` 與 `rdc repo delete` 列入，讓 Claude Code 每次都詢問。

## 任務範例

檢查機器：詢問 `prod-1` 的狀態。Claude Code 執行 `rdc machine status prod-1 -o json`，讀取機器、儲存庫、容器與服務。

部署儲存庫：

1. 要求將 `mail` 部署到 `prod-1`。
2. Claude Code 以 `rdc repo up mail@prod-1 --dry-run -o json` 預覽。
3. 經您核准後，它會執行 `rdc repo up mail@prod-1 --yes`。

診斷不健康的容器：

1. Claude Code 以 `rdc machine status prod-1 --containers -o json --fields name,status,repository` 列出容器狀態。
2. 它以 `rdc repo logs nextcloud@prod-1 -c nextcloud-app --lines 50` 讀取最近的紀錄。

同步檔案：`rdc repo sync upload mail@prod-1 --local ./config --dry-run` 用於預覽，拿掉 `--dry-run` 的同一個指令則會實際傳輸。

## 使用技巧

- Claude Code 執行時沒有終端機，因此輸出本來就是 JSON，`-o json` 可以省略。
- `rdc --help-all` 可讓 Claude Code 找到所有指令。
- 只需要部分鍵時，`--fields` 可減少背景資訊的用量。
- 當前置條件不符時，Claude Code 會把錯誤中 `next.options[].run` 欄位的指令轉達給使用者。

## 相關內容

- [AI 代理程式的安全與防護機制](/zh-Hant/docs/ai-agents-safety)
- [MCP 伺服器設定](/zh-Hant/docs/ai-agents-mcp)
- [JSON 輸出參考](/zh-Hant/docs/ai-agents-json-output)
