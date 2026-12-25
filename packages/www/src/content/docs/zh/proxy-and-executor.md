---
title: 代理与执行器
description: 浏览器和瘦客户端命令如何通过一个在收到任何内容之前先证明自身身份的命令服务来运行
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4
language: zh
sourceHash: "72d84669efb947f6"
sourceCommit: "87a3d0cb9f85285dcb8ea5bdebfe149e17b06002"
---

# 代理与执行器

默认情况下，`rdc` 在运营者的机器上运行，使用其配置和 SSH 密钥，直接连接服务器。代理模型把这一过程一分为二：一个瘦客户端，以及一个运行实际工作的**命令服务**（即执行器）。[Web 控制台](/zh/docs/web-console)的 Run 按钮和 CLI 的 `--proxy` 参数都是瘦客户端，并使用同一个协议。

## 命令意图

瘦客户端发送命令的标识符（它在 CLI 契约中的路径，例如 `repo up`）及其参数。命令服务在同一份契约中解析该命令，并通过自己的 SSH 连接运行它。输出会流回客户端。

命令服务就是用 `rdc serve` 作为服务器启动的 CLI，有两种部署位置：

- **`--mode daemon`** 运行在组织控制的主机上，并像任何 CLI 一样注册（参见[注册与同步](/zh/docs/config-storage-sync)）。SSH 从不离开组织的网络，任何 Rediacc 系统都看不到密钥。它要求把 `REDIACC_TOKEN` 设为由所有者或管理员创建、带有 `proxy:exec` 和 `audit:write` 范围的账户令牌，并且除非用 `--host` 另行指定，否则监听 `127.0.0.1`。非回环地址会被拒绝，除非同时提供 `--tls-cert` 和 `--tls-key`；提供后守护进程以 HTTPS 提供服务，因此 Bearer 令牌绝不会在网络上明文传输。
- **`--mode container`** 运行在 Rediacc 于各区域托管的容器中，每个组织各有一个独立容器。它不存储配置密钥。它在工作期间会在其工作内存中打开配置的部分内容：[它打开什么、打开多久](/zh/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)。

## 托管会话

托管的命令服务从不接收组织密钥。

1. **经过证明的身份。** 服务会为其会话邀约签名，浏览器或 CLI 会对照内置于客户端的密钥来检查签名。被改写的邀约无法通过检查，也不会向它发送任何内容。
2. **绑定的会话。** 为某个会话、组织和目标发送的材料，无法在另一个会话中打开。
3. **配置部分的密钥。** 对于每条命令，客户端发送命令、其审批，以及服务为该命令打开的那些配置部分的密钥。服务持有这些部分，直到命令结束。AI 聊天、计划运行和远程 MCP 有[各自的规则](/zh/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)。
4. **密封的输出。** 输出以加密形式返回，所以账户服务器和边缘节点只承载密文。
5. **限制。** 会话在空闲 30 分钟后结束，最长 8 小时，并在浏览器中配置被锁定时结束。

一个会话属于一个授权和一个团队。同时属于两个团队的用户会得到两个会话和两份配置，一个团队的配置绝不会提供给另一个团队。授权自最后一次使用起持续 30 分钟。当执行器不再识别某个会话时（`EXECUTOR_SESSION_UNKNOWN`，例如重启之后），CLI 会打开新会话并把命令重试一次。

危险命令带有由成员审批密钥针对该命令签署的审批，服务对每份审批只运行一次。无人值守的工作，例如计划例程和代理授权，会收到为其批准的机器和仓库，连同配置的 SSH 密钥、设置和状态部分。

## 配置变更

`repo create` 或 `repo fork` 等向配置中添加仓库的命令，会在操作机器之前先把变更保存到配置存储。`repo delete` 则先在机器上执行，之后再修改配置。如果该变更无法保存，条目会保留，再次运行不带 `--proxy` 的 `rdc repo delete` 即可解决。托管服务不持有任何能够保存配置的密钥。它返回变更，由浏览器或 `rdc` 在该成员所在团队有权修改的范围内检查并保存。来自其他设备的并发变更会被合并并重试。通过远程 MCP 进行的更改会保持密封状态等待，直到有人在浏览器中审批。当新仓库无法保存时，命令会在任何机器操作之前停止，并报告 `CONFIG_WRITE_UNAVAILABLE` 或 `CONFIG_WRITE_FAILED`，因此不会出现没有配置条目的卷或 fork。超时或数据流中断绝不会删除其任务可能仍在运行的仓库条目。修改类命令在审计事件无法送达时，也会以 `AUDIT_UNAVAILABLE` 失败。

## 哪些可以通过代理运行

契约中的每条命令都带有一个 `proxyCapable` 标志，无论客户端发送什么，命令服务都会强制执行它。

| 命令类型 | 支持代理 |
|---|:---:|
| 机器平面、非交互式（部署、备份、状态、日志） | 是 |
| 配置平面，在契约中标记为可远程使用（例如 `config show`、`config set`、`machine add`） | 是 |
| 配置平面，未标记（例如 `config edit`；Web 控制台会把这些路由到其配置编辑器） | 否 |
| 交互式（终端、VS Code 会话） | 否，没有 TTY |
| 客户端侧的传输，例如 `rdc repo sync` | 否，执行器无法访问客户端的文件 |

Web 控制台读取同一个标志来决定某条命令是否有 Run 按钮。

## 已知机器与访问

命令服务会拒绝没有已记录主机身份的机器（`SSH_HOST_KEY_UNPINNED`）。用 `rdc machine scan-keys <machine>` 记录一次，或在 Web 控制台中确认指纹。机器通行证、来源地址限制及其错误见[访问与机器通行证](/zh/docs/proxy-and-executor-access)。

## 任务

每个机器平面命令都在机器上作为任务运行，所以连接中断绝不会停止工作。短任务会在同一个请求中返回结果，更长的任务则返回一个任务 ID，供轮询或等待。参见[任务、票据与轮询](/zh/docs/proxy-and-executor-jobs)。

## 相关内容

- [Web 控制台](/zh/docs/web-console)
- [配置存储](/zh/docs/config-storage)
- [安全模型](/zh/docs/security-model)
