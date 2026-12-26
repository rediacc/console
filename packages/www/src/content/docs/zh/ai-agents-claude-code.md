---
title: Claude Code 设置指南
description: 分步指南，说明如何配置 Claude Code 以自主管理 Rediacc 基础设施。
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 31
language: zh
sourceHash: "3202010b720b586d"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

Claude Code 通过 `rdc` CLI 与 Rediacc 协同工作。项目文件一次性告诉它命令和规则，CLI 则会把 Claude Code 识别为代理并应用[代理防护措施](/zh/docs/ai-agents-safety)：敏感更改需要 `--current`，`rdc config edit` 会被拒绝，除非人工选择开启，否则 grand 仓库保持关闭。

## 设置

1. 安装 CLI：`curl -fsSL https://www.rediacc.com/install.sh | bash`。
2. 把 [AGENTS.md 模板](/zh/docs/agents-md-template)作为 `CLAUDE.md` 复制到项目根目录。
3. 在项目目录中启动 Claude Code。它启动时会读取 `CLAUDE.md`，并将其保留为上下文。

最简的 `CLAUDE.md` 需要常用操作和三条规则：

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

## 预先授权只读命令

Claude Code 在运行 `rdc` 之前会请求许可。若想让只读检查跳过提示，请在 Claude Code 设置中允许以下模式：

- `rdc machine status *`
- `rdc machine health *`
- `rdc repo list`

不要把 `rdc repo up` 和 `rdc repo delete` 列入其中，这样 Claude Code 每次都会询问。

## 示例任务

检查机器：请求查看 `prod-1` 的状态。Claude Code 会运行 `rdc machine status prod-1 -o json`，并读取机器、仓库、容器和服务信息。

部署仓库：

1. 请求把 `mail` 部署到 `prod-1`。
2. Claude Code 先用 `rdc repo up mail@prod-1 --dry-run -o json` 预览。
3. 获得批准后，它运行 `rdc repo up mail@prod-1 --yes`。

诊断不健康的容器：

1. Claude Code 用 `rdc machine status prod-1 --containers -o json --fields name,status,repository` 列出容器状态。
2. 它用 `rdc repo logs nextcloud@prod-1 -c nextcloud-app --lines 50` 读取最近的日志。

同步文件：`rdc repo sync upload mail@prod-1 --local ./config --dry-run` 用于预览，去掉 `--dry-run` 的同一条命令才会真正传输。

## 提示

- Claude Code 在没有终端的环境下运行，所以输出本来就是 JSON，`-o json` 可以省略。
- `rdc --help-all` 能让 Claude Code 发现所有命令。
- 只需要部分键时，用 `--fields` 可以降低上下文占用。
- 前置条件不满足时，Claude Code 会把错误的 `next.options[].run` 字段中的命令转告用户。

## 相关内容

- [AI 代理安全](/zh/docs/ai-agents-safety)
- [MCP 服务器设置](/zh/docs/ai-agents-mcp)
- [JSON 输出参考](/zh/docs/ai-agents-json-output)
