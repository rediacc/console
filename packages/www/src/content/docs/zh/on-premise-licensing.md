---
title: "本地部署许可"
description: "本地部署服务器如何通过委托证书获得许可，以及如何应用、续期和排查问题。"
category: "Guides"
tags:
  - account
  - security
subcategory: setup
order: 5.1
language: zh
sourceHash: "1b2e28f4417b433d"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# 本地部署许可

本地部署服务器在上游签名的委托证书之下，在本地签发许可证。该证书授权服务器自己的签名密钥，并使其保持在订阅的方案限额之内。密码学设计见[许可链与委托](/zh/docs/license-chain)。本页介绍具体操作。

## 一个订阅，一个部署

一个订阅最多持有一份有效的委托证书。每个部署都根据自己的本地账本执行限额，所以第二份证书会使配额成倍增加，且无法对账。预发布、灾难恢复或另一个区域等独立环境，各自需要一个订阅。创建第二份有效证书会被拒绝，并指出现有的证书，同时给出选择：续期（保留链）或吊销后重新创建（重置链）。

## 证书如何到达

部署在机器上生成签名密钥，已登录的账户为这一个密钥颁发证书。部署需要一个能够颁发委托证书的登录。较旧的登录，或没有该范围的成员，会被告知以所有者或管理员身份并通过 2FA 重新运行 `rdc auth login`。也可以在门户的**证书**下创建证书。对于无法连接账户服务器的机器，参见[本地部署离线与 CLI](/zh/docs/on-premise-offline)。

## 更换或续期证书

```bash
rdc server cert apply accounts.example.com                       # from the logged-in account
rdc server cert apply accounts.example.com --cert cert.json      # from a file
rdc server status accounts.example.com                           # confirm the new certificate id
```

该命令把证书交给运行中的服务器，由服务器验证并回应。可以对账户服务器发起出站 HTTPS 的服务器，会在临近到期时使用安装期间创建的、仅限续期的令牌自动续期。续期失败时会保留当前证书直到其过期，并在稍后重试。

## 证书被拒绝时

服务器启动时会拒绝格式错误、为其他密钥签发或未经 Rediacc 签名的证书。服务器会将其搁置，继续运行，但不签发任何许可证：对许可证请求返回 503 `DELEGATION_CERT_REFUSED`，`rdc server status` 会显示 `cert REFUSED (reason)`。状态中也会显示免费层级，但在这种状态下，服务器只能把免费许可证的请求转发给 Rediacc，这需要互联网连接。请用有效的证书运行 `rdc server cert apply` 来修复。

过期的证书则不同：它仍保持加载状态，但此时服务器同样不签发任何许可证：对许可证请求返回 503 `DELEGATION_CERT_EXPIRED`。机器也会拒绝此前用同一证书签发的许可证。`repo create`, `repo fork`, `repo commit`, `repo merge`, `repo promote`, `repo resize`, `repo expand`, `repo push`, `repo pull`, `repo migrate`以及定时备份会停止，直到应用有效的证书并续期许可证。`repo up`, `repo exec`, `repo down` 以及重启后的自动启动仍可使用，运行中的服务继续工作。

| 原因 | 成因 |
|---|---|
| `malformed` | 该文件不是有效的证书 |
| `bad-signature` | 不是由配置的上游密钥签名 |
| `wrong-key` | 是为与本服务器不同的密钥签发的 |
| `expired` | 已超过其有效期 |
| `not-newer` | 不比当前生效的证书更新 |
| `other-subscription` | 属于另一个订阅 |
| `chain-ahead`、`chain-fork` | 与服务器本地的签发账本不匹配 |
| `no-upstream-key` | 服务器没有可用于验证的上游密钥 |

## 安全属性

委托模型可防御伪造的许可证（服务器只在方案限额之内签发）、跨部署共享证书（续期后的证书只适合请求它的服务器的链）、多个部署绕过配额（每个订阅一份证书）以及链的回滚。续期令牌只授予续期权限。

它无法防御本地部署私钥的泄露，泄露的私钥在证书到期之前都可以签发许可证。请吊销该证书，为新的密钥签发新证书，并把由旧密钥签发的许可证视为可疑。上游主密钥是信任的根。

## 相关内容

- [本地部署安装](/zh/docs/on-premise)
- [本地部署离线与 CLI](/zh/docs/on-premise-offline)
- [许可链与委托](/zh/docs/license-chain)
- [订阅与许可](/zh/docs/subscription-licensing)
