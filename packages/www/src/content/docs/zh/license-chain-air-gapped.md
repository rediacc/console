---
title: "离线隔离环境的续期与审计"
description: "在没有出站访问的情况下续期委托证书，检测共享的证书，并为本地部署服务器配置邮件。"
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.2
language: zh
sourceHash: "a7904568d5665bf8"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# 离线隔离环境的续期与审计

没有出站 HTTPS 访问的本地部署，通过手动传递的签名文件来续期其委托证书。同样的链检查也让 Rediacc 能够察觉证书是否被共享。

## 离线续期证书

1. 在本地部署的管理页面，选择 **Download renewal request**。该文件包含本地链位置，并由该部署签名。
2. 通过 U 盘或加密邮件，把文件转移到可以访问门户的机器上。
3. 在门户的 **/account/delegation-certs** 页面，选择 **Upload renewal request** 并选择该文件。
4. 下载新证书，并把它转移回本地部署服务器。
5. 在本地部署的管理页面上传它。

上游会拒绝早于 7 天的请求、由与当前有效证书不同的密钥签名的请求，以及没有可续期的有效证书的请求。因链不匹配而被拒绝的请求属于被检测到的分叉（见下文）。被拒绝的请求不会影响当前证书。

文件在传递期间，部署会继续签发许可证。新证书上传后，如果它链接到本地账本中的某个已知位置，部署就会接受它。领先于本地链、或与本地链不一致的证书会被拒绝，并返回 `chain-ahead` 或 `chain-fork`。不需要冻结写入。

## 分叉检测

共享证书，或者用同一份证书运行两台服务器，会使它们的链出现分歧。续期时，上游会把上报的链位置与自己的记录比较。不匹配会被拒绝，返回 `CHAIN_FORK_DETECTED` 以及链出现分歧的序号。续期后的证书会从合法的链继续，所以位于分歧副本上的机器会拒绝新的许可证。

## 定期审计

本地部署服务器可以在不续期的情况下检查链的完整性。上游会回复有效，或指出链出现差异的第一个序号。默认是每周审计一次，通过本地部署环境中的上游审计地址来配置。

## 邮件传输

本地部署服务器通过两种传输方式之一发送账户邮件（魔法链接、密码重置、安全通知），在启动时用 `EMAIL_TRANSPORT` 选择。

| 传输方式 | 设置 |
|---|---|
| `ses`（默认） | `AWS_SES_ACCESS_KEY_ID`、`AWS_SES_SECRET_ACCESS_KEY`、`AWS_SES_REGION`、`AWS_SES_FROM` |
| `smtp` | `EMAIL_TRANSPORT=smtp`、`SMTP_HOST`、`SMTP_PORT`、`SMTP_USER`、`SMTP_PASSWORD`、`SMTP_SECURE`、`SMTP_FROM` |

任何 SMTP 服务器都可以使用，例如 Exchange、Postfix、SendGrid 或 Mailgun。各种传输方式下的模板完全相同。

## 相关内容

- [委托证书](/zh/docs/license-chain-delegation)
- [许可链与委托](/zh/docs/license-chain)
- [本地部署安装](/zh/docs/on-premise)
