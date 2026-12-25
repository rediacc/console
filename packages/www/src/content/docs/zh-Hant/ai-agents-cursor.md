---
title: Cursor 設定指南
description: 使用 .cursorrules 與終端機整合，設定 Cursor IDE 搭配 Rediacc 基礎架構使用。
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 32
language: zh-Hant
sourceHash: "edd35d6dee0db98a"
---

簡單來說：`.cursorrules` 會把 Rediacc 的背景資訊載入 Cursor 的 AI；終端機則讓它在您實際的機器上執行 `rdc` 指令。

## 快速設定

1. 安裝 CLI：`curl -fsSL https://www.rediacc.com/install.sh | bash`
2. 將 [AGENTS.md 範本](/zh-Hant/docs/agents-md-template)複製到專案根目錄，命名為 `.cursorrules`
3. 在 Cursor 中開啟專案

Cursor 在啟動時讀取 `.cursorrules`。需要注意的是，上下文視窗（context window）的容量有限，因此檔案內容應聚焦在您實際的機器與儲存庫，而不是通用的樣板文字。

## .cursorrules 設定

在專案根目錄建立 `.cursorrules`，寫入 Rediacc 基礎架構的背景資訊。完整版本請參閱 [AGENTS.md 範本](/zh-Hant/docs/agents-md-template)。

應包含的重點段落：

- CLI 工具名稱（`rdc`）與安裝方式
- 帶有 `--output json` 旗標的常用指令
- 架構概觀（儲存庫隔離、Docker 常駐程式）

## 終端機整合

Cursor 可以透過內建的終端機執行 `rdc` 指令。常見用法如下：

### 查看狀態

詢問 Cursor：*「檢查我的正式環境伺服器狀態」*

Cursor 會在終端機中執行：
```bash
rdc machine status prod-1 -o json
```

### 部署變更

詢問 Cursor：*「部署更新後的 nextcloud 設定」*

Cursor 會在終端機中執行：
```bash
rdc repo up nextcloud@prod-1 --yes
```

### 檢視紀錄

詢問 Cursor：*「顯示 mail 容器最近的紀錄」*

Cursor 會在終端機中執行：
```bash
rdc repo logs mail@prod-1 -c mail-postfix --lines 100
```

## 工作區設定

團隊專案可以在 `.cursor/settings.json` 加入 Rediacc 專用的 Cursor 設定：

```json
{
  "terminal.defaultProfile": "bash",
  "ai.customInstructions": "Use rdc CLI for all infrastructure operations. Always use --output json when parsing results."
}
```

## 使用技巧

- Cursor 的 Composer 模式很適合多步驟的基礎架構工作
- 在 Cursor 聊天中使用 `@terminal` 可引用最近的終端機輸出
- `rdc --help-all` 指令可讓 Cursor 取得完整的指令參考
- 將 `.cursorrules` 與 `CLAUDE.md` 檔案搭配使用，可與最多種 AI 工具相容
