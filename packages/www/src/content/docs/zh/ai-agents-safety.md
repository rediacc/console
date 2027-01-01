---
title: AI 代理安全与防护措施
description: Rediacc 如何防止 AI 编程助手泄露密钥、覆盖凭证或提升权限：所有界面共用一个决策、开启加策略上限，以及哈希链式审计日志。
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 35
language: zh
sourceHash: "deb45322557afc46"
sourceCommit: "19a15edef582dde7a257d523b505dd7850e4657f"
---

当 Claude Code、Cursor、Gemini CLI、Copilot CLI 或类似助手驱动 `rdc` 时，CLI 会检测到它，并应用比键盘前的人更严格的规则集。即使代理试图用话术绕过，这些防护措施依然有效。

## 代理能做什么，不能做什么

- **允许：** 读取已脱敏密钥的配置（`config show`、`config field get`），以及在仅更改公开字段、或同时提供正确 `--current` 的情况下使用 `config field set`。
- **拒绝，并给出人工替代办法：** 任何 `--reveal`（请使用 `--digest`），以及不带仓库的 `term connect <machine>`（请先分叉一个仓库，再连接到该分叉）。
- **拒绝，无法覆盖：** 任何形式的 `config edit`、`config field rotate`、恢复某个配置的备份，以及 `vault disable`。更改配置中的策略、账户服务器、与配置存储的关联、AI 提供商的地址、云提供商模块的来源或 rdc 在机器上安装的程序的路径，同样如此。这些操作由人工在终端中完成。
- **未开启则拒绝：** 更改 grand（生产）仓库、更改谁可以登录某台机器（`config access`、`machine access`），以及集群或数据存储的生命周期操作。

每一次拒绝都会写入[审计日志](/zh/docs/ai-agents-safety-audit)。整份配置文档的编辑没有代理路径，因为配置中包含每个仓库的磁盘密钥。

## 如何检测代理

当进程自身的环境中，或者在 Linux 上任何父进程的环境中，`REDIACC_AGENT`、`CLAUDECODE`、`GEMINI_CLI` 或 `COPILOT_CLI` 为 `1`，或设置了 `CURSOR_TRACE_ID` 时，CLI 就把该进程视为代理，因此清除了自身变量的代理仍会被检测到。检测无法禁用，远程 MCP 调用始终算作代理调用。

## 一个决策：开启与策略上限

CLI、两个 MCP 服务器、`rdc --proxy` 和 Web 控制台共用同一个决策，因此它们拒绝和允许的事项一致。代理只有在两个条件同时满足时才能行动。

1. **策略上限。** 组织策略经团队策略收窄后，决定调用方可以使用哪些命令、机器和仓库，以及是否允许更改 grand 仓库和进行集群操作。没有策略记录时，所有者和管理员可以操作，成员不可以。通过命令服务时，更改原始应用还需要有人针对这一步提供通行密钥。任何已连接的 AI 都不会进行这种更改，任何无人值守运行的任务也不会。只有所有者和管理员能编写已存储配置的组织策略，团队管理员还可以编写本团队的策略，本地配置文件也可以带有自己的策略，`rdc` 只允许人工更改它（[安全模型](/zh/docs/security-model#policy)）。
2. **人工开启。** 在上限之内，由人工指明代理可以更改的 grand 仓库或集群。
   - **本地代理：** 在终端中导出 `REDIACC_ALLOW_GRAND_REPO`（仓库名称，或 `*`）或 `REDIACC_ALLOW_CLUSTER_OPS`（集群名称，或 `*`），然后启动代理。代理在会话中途设置的变量不算数。
   - **远程代理：** 开启项是授权的一部分（[远程 MCP 服务器](/zh/docs/ai-agents-mcp-remote)）。

开启项永远不会扩大上限。分叉无需开启，CLI 无法识别的仓库按 grand 处理。

在 Windows 上的检查弱于 Linux 和 macOS。如果 CLI 无法验证某个开启项，它会拒绝该项并说明验证不可用；重新安装 `rdc` 即可解决。

对 grand 仓库的破坏性更改（例如 `repo delete`）仍会先询问：MCP 客户端会显示提示，在 CLI 上则由人工带上 `--confirm-grand <repo>` 重新运行命令。

每次拒绝都带有稳定的错误代码，例如 `POLICY_DENIED`、`GRAND_REPO_DENIED` 或 `AGENT_OPT_IN_MISSING`，因此脚本可以根据代码分支处理（[JSON 输出](/zh/docs/ai-agents-json-output)）。

## 行为模型的局限

这些防护措施是行为层面的，而不是密码学层面的。以与配置文件相同的用户身份运行的代理可以直接读取和更改该文件，包括其中的本地策略。如需密码学层面的强制执行，请使用[加密配置存储](/zh/docs/config-storage)，其中服务器会拒绝 `--current` 前置条件不匹配的写入。

## Rediacc 不隔离的内容

这些防护措施保护的是 Rediacc 自己的资源，而不是凭证存放在仓库内的第三方服务。分叉会复制父仓库的磁盘，包括 `.env` 文件。参见[密钥、脱敏与分叉](/zh/docs/ai-agents-safety-secrets#what-rediacc-does-not-isolate)。

## 相关内容

- [密钥与脱敏](/zh/docs/ai-agents-safety-secrets)
- [审计日志](/zh/docs/ai-agents-safety-audit)
- [MCP 服务器设置](/zh/docs/ai-agents-mcp)
- [安全模型](/zh/docs/security-model)
