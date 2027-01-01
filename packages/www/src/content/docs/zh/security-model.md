---
title: 安全模型
description: 在配置存储中谁能看到什么，密钥的作用范围如何划分，危险命令如何被批准，以及哪些是可以恢复的。
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14
language: zh
sourceHash: "3b5fc7f8d9da3501"
sourceCommit: "1fa326d94e7987ebde181d8b02d517da377a0530"
---

# 安全模型

本页说明配置存储保护什么、哪个密钥能打开什么、危险命令如何被批准，以及哪些是可以恢复的。设置方法见[配置存储](/zh/docs/config-storage)；会话和令牌见[账户安全与 API](/zh/docs/account-security)。

## 基本规则

一个组织密钥加密每个团队的配置；开启[团队隔离](/zh/docs/config-storage#team-isolation)时，则每个团队一个密钥。服务器只存储密文。它从不持有这些密钥中的任何一个、成员的解锁密钥或成员的私钥，所以无法解密配置。托管命令服务在工作期间会在其工作内存中打开配置的部分内容。对于 AI 聊天，打开的是整个配置，但 AI 提供商的密钥只打开正在使用的那一个。[它打开什么、打开多久](/zh/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)。

## 谁能看到什么

![密钥层级](/img/security-key-hierarchy.svg)

![谁能查看配置内容](/img/security-who-can-see.svg)

| 攻击者掌握 | 能看到配置内容 | 原因 |
|---|---|---|
| 仅一份数据库副本 | 否 | 配置数据不存储在数据库中 |
| 数据库和对象存储 | 否 | 没有成员的解锁密钥，仅凭服务器自己的层级是不够的 |
| 服务器被完全攻陷 | 仅凭存储的数据无法做到 | 服务器上没有组织密钥、解锁密钥或私钥。提供被篡改的 Web 应用的服务器，可以在配置处于解锁状态时使用密钥（[任何设计都无法阻止的情况](/zh/docs/security-model-console#what-no-design-can-stop)） |
| 被移除成员的设备 | 已经拉取的内容 | 下一次更换密钥之后，他们将一无所获 |
| 泄露的代理凭据 | 最多只有一个配置，并且是以该用户的身份 | 参见[安全模型：代理与策略](/zh/docs/security-model-agents) |

服务器仍然可以看到元数据（配置 ID、团队、版本、时间戳、大小），并且可以拒绝或延迟请求，以及删除配置。每个存储的数据块都与其存储、配置、团队和版本绑定，所以服务器无法在不被发现的情况下替换或编辑其中任何一个，CLI 也会拒绝比它见过的版本更旧的版本。

## 密钥范围

![密钥范围](/img/security-key-scope.svg)

- 默认情况下，每个组织一个配置存储和一个组织密钥。此时团队是服务器端的访问控制，而不是单独的密钥。启用[团队隔离](/zh/docs/config-storage#team-isolation)后，每个团队都有自己的存储和密钥。
- 每个成员都有一个用于访问组织密钥的个人密钥，成员的每一种解锁方式（解锁密钥或恢复码）都能打开它。
- 每个配置都有自己的内容密钥，所以针对某一个配置的授权无法打开其他任何配置。
- 机器机密注册一台无界面机器，并以生成它的成员的身份行事。

## 审批与通行密钥

每条危险命令都需要点按一次审批密钥，组织可以允许限时的例外。角色和模式见[安全模型：审批、密钥更换与恢复](/zh/docs/security-model-approvals)。每位成员都保留恢复码。建议在另一台设备上备有单独的审批密钥。

## 策略

组织策略经团队策略收窄后，是代理可以做什么的上限。它以加密形式存储，所以服务器无法读取。只有所有者和管理员（以及对其团队而言的团队管理员）能编写它，需要 2FA、提升的会话和一次审批。详情见[安全模型：代理与策略](/zh/docs/security-model-agents#policy)。

## 代理与远程 MCP

远程 MCP URL 指向一个授权，不携带任何密钥。凭据在请求头中传递，放在 URL 中的凭据会被拒绝。授权默认 7 天后过期。泄露的凭据会以该用户的身份在那一个配置上行动，直到授权过期或被吊销。详情见[安全模型：代理与策略](/zh/docs/security-model-agents#agents-and-remote-mcp)。

## 密钥更换

更换组织密钥会为每个配置重新加密，被移除的成员不会收到任何内容（[详情](/zh/docs/security-model-approvals#key-change)）。

## 哪些是可以恢复的

丢失设备或丢失解锁密钥，可以通过恢复套件恢复。丢失了所有东西的成员，由所有者或管理员重新添加。如果最后一位密钥持有者丢失了所有东西，则无法恢复任何内容。参见[恢复](/zh/docs/security-model-approvals#what-is-recoverable)。

## 相关内容

- [安全模型：代理与策略](/zh/docs/security-model-agents)
- [安全模型：审批、密钥更换与恢复](/zh/docs/security-model-approvals)
- [安全模型：控制台与浏览器](/zh/docs/security-model-console)
- [配置存储](/zh/docs/config-storage)
- [账户安全与 API](/zh/docs/account-security)
