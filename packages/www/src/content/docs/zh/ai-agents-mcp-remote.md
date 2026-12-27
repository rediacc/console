---
title: 远程 MCP 服务器
description: "无需在电脑上安装任何东西即可连接 claude.ai：远程 MCP 服务器、登录方式、授权允许的操作、令牌有效期、区域和各项限制。"
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 34
language: zh
sourceHash: "027cab492d5d1641"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

要连接 claude.ai 或类似的 AI 应用，请在门户中创建授权，把它的 URL 提供给该应用，然后登录。电脑上无需安装任何东西。远程 MCP 服务器让代理无需在其所在机器上安装 `rdc` 就能访问某个配置。每个代理连接到一个授权的 URL：`https://mcp.<region>.rediacc.cloud/g/<grantId>`。授权会指明一个配置、一个到期时间和一个范围：只读标志、工具白名单，以及机器和仓库名称模式。工具调用在组织的执行器上运行。由 Rediacc 托管的执行器会在其工作内存中打开授权中的机器和仓库及其机密，以及配置的 SSH 密钥和设置。它可以在两次调用之间让它们保持打开，直到授权结束（[详情](/zh/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)）。

## 连接代理

1. 在账户门户中为该配置创建授权，并复制其 URL。
2. 把该 URL 添加到 MCP 客户端。
3. 客户端提示时登录（OAuth），或发送该授权的代理 bearer 令牌。

两种凭证形式都能标识授权。URL 中的授权 ID 只是用来命名它。

| 形式 | 用途 | 发送方式 |
|---|---|---|
| OAuth 访问令牌 | claude.ai 等交互式客户端 | `Authorization: Bearer <token>` |
| 代理 bearer `rmcp_<grantId>.<secret>` | 无界面代理 | `Authorization: Bearer` 或 `x-api-key` |

查询字符串中的凭证会被拒绝，返回 400。缺失、已过期或为其他授权签发的 OAuth 令牌会得到 401，并带有 `WWW-Authenticate` 头，指向该授权的受保护资源文档，让客户端刷新或重新登录。未知授权、错误的密钥以及属于其他授权的 bearer 都只会得到一个不带内容的 401。

## OAuth

该服务器是支持 PKCE（仅限 S256）的 OAuth 2.1 授权服务器。客户端通过 Client ID Metadata Document 或动态客户端注册来注册。发现流程从 `/.well-known/oauth-authorization-server` 开始，按授权则是 `/.well-known/oauth-protected-resource/g/<grantId>`。

客户端发送 `resource=https://mcp.<region>.rediacc.cloud/g/<grantId>`。授权只会为该 resource 所指明的授权完成，令牌也只在该授权的 URL 上有效。

| 令牌 | 有效期 |
|---|---|
| 访问令牌 | 1 小时与授权剩余时间中较短者 |
| 刷新令牌 | 30 天与授权剩余时间中较短者 |

令牌的寿命不会超过其授权。刷新令牌会轮换，同一个令牌出示两次会吊销该授权的 OAuth 会话。

## 范围

一个授权只服务于它所指明的那个配置。指明其他配置的工具调用会在任何操作运行之前以 `REDIACC_GRANT_SCOPE` 拒绝。拥有多个配置的用户需要为每个配置分别创建一个授权。不在白名单中的工具，或只读授权下的写入工具，不会出现在工具列表中，调用时也会被拒绝。

可以处理原件的代理，每次更改仍需获得同意。代理会向创建授权的人显示一个链接和一个代码，由其用通行密钥批准该确切命令。对副本的更改无需同意。

删除原件需要更多步骤。创建授权时，本人可以勾选允许代理向自己提出此请求。之后每次都会看到一个专用页面，用通行密钥确认并输入应用的名称。删除时，应用会立即停止，机器会将其磁盘保留至少七天。在此期间可用 `rdc repo undelete` 恢复，并用 `rdc repo up` 启动；门户中其机器的页面会在“已删除”下列出它。之后只有在存在备份时才能从备份恢复。没有勾选的授权绝不会删除原件，组织也可以对所有成员禁止此操作。自托管服务器上没有此勾选项，任何已连接的代理都不会删除原件。

## 区域

授权 ID 以其区域开头，例如 `eu_`。在其他区域的服务器上请求该授权，会收到 421 以及正确的 URL：

```json
{
  "code": "REDIACC_WRONG_REGION",
  "message": "This grant lives in the us region. Use https://mcp.us.rediacc.cloud/g/us_...",
  "region": "us",
  "mcpUrl": "https://mcp.us.rediacc.cloud/g/us_..."
}
```

## 过期的授权与限制

已过期、已被吊销，或因配置密钥轮换而失去密钥的授权，仍会响应 `initialize` 和工具列表。之后每次工具调用都会返回 `REDIACC_GRANT_EXPIRED`、`REDIACC_GRANT_REVOKED` 或 `REDIACC_KEY_ROTATED`，并附带 `reauthUrl`，用户打开它即可重新授权。

每个授权允许每分钟 60 次调用，以及 5 个并发进行中的调用。超出任一限制的调用会返回 `REDIACC_RATE_LIMITED` 和 `retryAfterSeconds`。

## 相关内容

- [MCP 服务器设置](/zh/docs/ai-agents-mcp)
- [工具参考](/zh/docs/ai-agents-mcp-tools)
- [AI 代理安全](/zh/docs/ai-agents-safety)
