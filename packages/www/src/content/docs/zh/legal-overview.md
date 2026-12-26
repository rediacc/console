---
title: "合规究竟要求什么"
description: "Rediacc 的自托管架构如何对应主要的合规框架，以及哪些责任仍由客户承担。"
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 0
language: zh
sourceHash: "3ac5b816ec5cb564"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

Rediacc 运行在客户自己的机器上。在分叉和部署期间，仓库数据始终保留在这些机器上，客户既是这些数据的控制者，也是处理者。当客户使用[托管命令服务](/zh/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)和 AI 聊天时，对于这两者读取的内容，Rediacc 是处理者。托管备份以加密形式存储，密钥由客户持有。本节的各页把 Rediacc 的技术能力对应到具体的法规，并附上官方文本的链接。

这些页面说明架构如何支持某项要求。它们都不是法律意见，也不是认证。政策、流程、培训和第三方审计仍是客户的工作。

## 框架

| 框架 | 范围 | 页面 |
|-----------|-------|------|
| GDPR | 欧盟数据保护 | [GDPR](/zh/docs/legal-gdpr) |
| SOC 2 | 信任服务标准 | [SOC 2](/zh/docs/legal-soc2) |
| HIPAA | 美国健康信息 | [HIPAA](/zh/docs/legal-hipaa) |
| CCPA | 加州隐私权 | [CCPA](/zh/docs/legal-ccpa) |
| ISO 27001 | 信息安全控制措施 | [ISO 27001](/zh/docs/legal-iso27001) |
| PCI DSS | 支付卡数据 | [PCI DSS](/zh/docs/legal-pci-dss) |
| NIS2 与 DORA | 欧盟网络安全与金融韧性 | [NIS2 与 DORA](/zh/docs/legal-nis2-dora) |
| 数据驻留法律 | PIPL、LGPD、KVKK、PIPA 等 | [数据主权](/zh/docs/legal-data-sovereignty) |

## 共同基础

每个框架页面都对应到相同的能力。

- **静态加密。** 每个仓库都使用自己的密钥进行静态加密。仓库凭证保存在客户的配置中。
- **隔离。** 每个仓库运行在自己的 Docker 守护进程和网络中，所以不同仓库的容器之间不会通信。
- **本地分叉。** `rdc repo fork` 在几秒内于同一台机器上制作副本，无需网络传输。
- **加密备份。** `rdc repo push` 和 `rdc repo pull` 通过 SSH 传输加密的卷。参见[备份目标位置](/zh/docs/backup-destinations)。
- **审计日志。** 记录身份验证、API 令牌、配置存储操作、许可和 CLI 机器操作。组织管理员可在门户活动页面读取；如需导出，可通过支持渠道申请。
- **可选的配置存储。** 配置在上传之前在客户端加密，服务器只持有密文。参见[配置存储](/zh/docs/config-storage)。
- **事件证据。** 付费方案增加了事件计时。每个仓库的网络流量记录正在计划中，在 Rediacc 托管的账户上尚不可用。参见[事件响应](/zh/docs/incident-response)。

## 不在涵盖范围内的内容

账户服务（门户、许可、审计日志、配置存储）由 Rediacc 在美国公司 Cloudflare 上运营，处理成员邮箱和审计事件等账户数据。这些数据存放在哪里，由所选的区域决定：参见[数据区域](/zh/docs/data-regions)。

## 接受条款

位于 **/account/terms** 的“服务条款”页面记录成员已接受现行的服务条款。新版本生效时会出现该页面。已经接受的账户会看到已接受的版本和一个 **继续** 控件。

- **接受并继续** 会保存对现行版本的接受，并返回所请求的页面。
- **查看** 会打开已发布的服务条款和隐私政策，入口在更新通知中，以及账户设置里的“法律”卡片中。该卡片还会列出每个已发布的版本，以及该成员接受的日期。

## 相关内容

- [架构](/zh/docs/architecture)
- [仓库](/zh/docs/repositories)
- [账户安全](/zh/docs/account-security)
