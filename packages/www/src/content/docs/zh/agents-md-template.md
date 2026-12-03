---
title: 面向 AI 助手的 AGENTS.md 模板
description: 可直接复制的模板，用于配置 Claude Code、Cursor 和其他 AI 编程助手来操作 Rediacc 基础设施。
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 50
language: zh
sourceHash: "de1d804c19fe0d7d"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

AI 编程助手会凭空编造不存在的 `rdc` 参数，也无法在不提问的情况下把仓库名称对应到机器。一份简短的指令文件可以同时解决这两个问题。把下面的代码块粘贴到项目的 `CLAUDE.md`、`.cursorrules` 或工具读取的任何文件中。

## 模板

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

## 自定义

1. 把 `<machine>` 和 `<repo>` 替换为真实名称。
2. 运行 `rdc repo list`，列出仓库及其所在机器和 GUID。
3. 运行 `rdc machine status <machine>`，确认机器可以访问。
4. 运行 `rdc --help-all` 查看所有命令。

## 各工具读取的位置

| 工具 | 文件 |
|---|---|
| Claude Code | 项目根目录下的 `CLAUDE.md` |
| Cursor | 项目根目录下的 `.cursorrules` |
| Cline | 系统提示词或项目指令 |
| Windsurf | 项目根目录下的 `.windsurfrules` |

## 相关内容

- [Claude Code 设置](/zh/docs/ai-agents-claude-code)
- [JSON 输出参考](/zh/docs/ai-agents-json-output)
- [AI 代理安全](/zh/docs/ai-agents-safety)
