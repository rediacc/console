---
title: MCP 服务器设置
description: 使用模型上下文协议（MCP）服务器，把 AI 代理连接到 Rediacc 基础设施。
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 33
language: zh
sourceHash: "ecf6d46229043e2b"
sourceCommit: "83e44bfe75179c0638e5226c62127e9399c783a0"
---

模型上下文协议（MCP）让 AI 代理把 `rdc` 操作当作工具来调用，而不必输入 shell 命令。Rediacc 提供两个 MCP 服务器，它们取自同一个工具注册表：一个是在用户机器上运行的本地服务器，另一个是为每个代理提供一个授权的远程服务器。

| 服务器 | 传输方式 | 启动方式 | 工具 |
|---|---|---|---|
| 本地 | stdio | `rdc mcp serve`，由代理拉起 | 所有工具 |
| 远程 | Streamable HTTP | `https://mcp.<region>.rediacc.cloud/g/<grantId>` | 除[仅限本地的工具](/zh/docs/ai-agents-mcp-tools#local-only-tools)之外的所有工具 |

本地服务器需要安装 `rdc`，并至少配置一台机器。远程服务器需要某个配置上的授权。

## 本地服务器

`rdc mcp serve` 通过 stdio 启动一个 MCP 服务器。代理把它作为子进程拉起，每次工具调用都会使用现有的配置和 SSH 密钥运行对应的 `rdc` 命令。调用之间不保留任何状态。

### Claude Code

1. 把服务器添加到项目的 `.mcp.json`：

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

2. 若要使用命名配置，在 `args` 末尾追加 `"--config", "production"`。
3. 重启 Claude Code，使其加载该服务器。

### Cursor

1. 依次打开 Settings、MCP Servers、Add Server。
2. 把名称设为 `rdc`，命令设为 `rdc mcp serve`，传输方式设为 stdio。

### 选项

| 选项 | 默认值 | 描述 |
|--------|---------|-------------|
| `--config <name>` | 默认配置 | 所有命令使用的命名配置 |
| `--timeout <ms>` | `120000` | 命令超时时间（毫秒） |

超出时限的命令会返回一个任务句柄。代理用 `job_wait` 和 `job_logs` 跟踪它，直到任务完成。

## 远程服务器

每个区域各运行一个 MCP 服务器。每个代理连接到一个授权的 URL，授权会指明一个配置、一个到期时间和一个范围：只读标志、工具白名单，以及机器和仓库名称模式。claude.ai 等交互式客户端通过 OAuth 登录，无界面代理则发送代理 bearer 令牌。凭证、令牌有效期、区域和速率限制见[远程 MCP 服务器](/zh/docs/ai-agents-mcp-remote)。

## 工具

[工具参考](/zh/docs/ai-agents-mcp-tools)列出了每个工具的描述以及是否具有破坏性，并附有对话示例。

代理连接时，服务器会发送一段简短介绍：什么是原始仓库和分叉、此连接可以做什么，以及被拒绝后该怎么做。`help` 工具会搜索所有 `rdc` 命令和英文文档，并返回准确的命令行、执行该命令的工具（如果有）以及文档页面。每个连接都有此工具，它不会更改任何内容。

有些 AI 应用会一次加载服务器的所有工具。对于这类应用，请在创建授权时选择**填入 20 个基本工具**。需要时才查找工具的应用使用完整列表效果最好。

被拒绝的调用会说明缺少什么；如果有人可以处理，还会给出命令或页面。

## 安全

除非人工在代理启动前选择开启，并且组织策略允许，否则 grand（原始）仓库对代理保持关闭。分叉无需选择开启。

1. 在启动承载该服务器的代理之前，先在终端中导出开启项：

```bash
export REDIACC_ALLOW_GRAND_REPO='gitlab'
```

2. 在同一个终端中启动代理。

代理在会话中途设置的变量不算数。每个仓库的密钥可以以摘要形式读取，但绝不能通过 MCP 写入：代理会把错误的 `next.options[].run` 字段中的命令转交给人工。参见 [AI 代理安全](/zh/docs/ai-agents-safety)和[仓库](/zh/docs/repositories-secrets)。

代理读取的文本（例如文件或日志）可能包含他人写入的指令。在分叉中，代理可能不经询问任何人就执行该指令，而分叉包含原始仓库数据的副本。对于会读取不可信来源文件的代理，请使用带只读授权的远程服务器。服务器会拒绝任何更改，代理无法在仓库中运行自己的命令，但可以启动仓库自带的健康检查。

## 相关内容

- [AI 代理安全](/zh/docs/ai-agents-safety)
- [Claude Code 设置](/zh/docs/ai-agents-claude-code)
- [JSON 输出参考](/zh/docs/ai-agents-json-output)
