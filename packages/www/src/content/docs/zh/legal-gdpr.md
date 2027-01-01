---
title: "GDPR 合规"
description: "Rediacc 的自托管架构如何对应 GDPR 对数据保护和隐私的要求。"
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 1
language: zh
sourceHash: "85ffe488263b846f"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

《通用数据保护条例》（GDPR）规范欧盟境内个人的个人数据如何被收集、处理和存储。全文：[条例 (EU) 2016/679](https://gdpr-info.eu/)。

Rediacc 是自托管的，所以仓库数据保留在客户的机器上，其中包含什么由客户决定。本页把相关条款对应到产品行为。法律责任仍由控制者承担。

## 条款映射

| 条款 | 要求 | Rediacc 功能 |
|---------|-------------|--------------------|
| [第 5 条](https://gdpr-info.eu/art-5-gdpr/)，原则 | 最小化、完整性、保密性 | 分叉在同一台机器上创建，无需网络传输。每个仓库在静态时都使用自己的密钥加密。 |
| [第 17 条](https://gdpr-info.eu/art-17-gdpr/)，删除权 | 应请求删除个人数据 | `rdc repo delete` 会停止应用，其机器在至少 7 天后移除磁盘；由人添加 `--now` 时则立即移除。请参见下面的“删除”。 |
| [第 25 条](https://gdpr-info.eu/art-25-gdpr/)，设计即保护 | 默认隐私 | 加密始终开启。仓库之间相互隔离。配置存储在客户端加密。 |
| [第 28 条](https://gdpr-info.eu/art-28-gdpr/)，处理者 | 第三方处理 | 分叉和克隆保留在客户的机器上。备份发送到客户选择的目的地；Rediacc 的托管存储运行在美国公司 Cloudflare 上，接收到的是加密后的备份。对于托管命令服务和 AI 聊天读取的内容，Rediacc 是处理者。 |
| [第 30 条](https://gdpr-info.eu/art-30-gdpr/)，记录 | 处理活动记录 | 审计日志涵盖身份验证、API 令牌、配置存储操作、许可和机器操作，并可从门户活动页面导出 JSON。 |
| [第 32 条](https://gdpr-info.eu/art-32-gdpr/)，安全 | 适当的技术措施 | 静态加密、每个仓库的隔离、仅限 SSH 的机器访问、限定范围的 API 令牌和可选的双因素认证。 |
| [第 33 条](https://gdpr-info.eu/art-33-gdpr/)，泄露通知 | 72 小时通知 | 事件计时从知悉时起算 72 小时，分阶段的报告会把其字段映射到第 33(3) 条。 |

## 删除

一项请求通常只涉及一个人。请在应用内部删除此人的记录。此前制作的副本仍包含这些记录：分叉、备份以及下面列出的磁盘。

`rdc repo delete` 会停止应用，其机器会将加密卷保留至少 7 天，以便撤销误操作。如需不经这段等待就擦除应用，由人在终端中运行 `rdc repo delete <repo>@<machine> --now`。对于已经删除的应用，同一命令会结束其等待期。分叉的卷会立即移除。

除非另行处理，以下内容在卷移除之后仍会留存：

- **云备份**会在删除一段时间后过期，前提是该删除经过人批准。未经这一批准的删除（例如由脚本或 AI 删除）之后，云备份会一直保留，直到由人用 `rdc backup purge` 将其删除。由人添加 `--now --purge-backups` 可让它们更早删除：删除在账户的[延迟销毁](/zh/docs/backup-restore-retention#delayed-destruction)期限结束时开始，默认为 7 天后。延迟为 0 时立即开始。
- **配置条目。** 被删除的应用或分叉的配置条目会连同可打开其备份的磁盘密钥一起保留，直到被清除，例如使用 `rdc repo admin archive purge <name>`。使用 `--now` 之后，该命令还会说明如何一并擦除密钥。
- **迁移后的旧磁盘。** `rdc repo migrate` 会将旧磁盘在旧机器上保留至少 7 天，使用 `--keep-source` 时则保留到有人将其删除为止。`rdc repo deleted list` 会列出所有被保留的磁盘，以及各自最早的移除时间。
- **移到一旁保留的副本。** 被推送或拉取[移到一旁保留](/zh/docs/backup-restore-machine-copy#when-the-copy-at-the-destination-may-be-newer)的副本会一直保留，直到有人将其删除。

其他机器上的副本、其他目的地的备份以及导出文件，仍由客户自行移除。

## 泄露通知

在付费方案中，事件响应会在宣布事件时启动 24 小时和 72 小时的计时。最终报告的一个月期限从通知起算。所选仓库的网络流量记录正在计划中，在 Rediacc 托管的账户上尚不可用。它们显示的是数据量和目的地，而不是内容。泄露是否需要通知，以及提交什么，仍由控制者判断。参见[事件报告](/zh/docs/incident-reports)。

## 非生产副本

生产环境的分叉带有生产数据。Rediaccfile 的 `up()` 钩子可以在分叉之后运行脱敏脚本，例如从数据库中移除个人数据、从会话中移除令牌，使开发副本只保留结构而不含身份信息。Rediacc 不会自动运行这类脚本；它们由客户自己提供。

## 控制者与处理者

对于仓库数据，客户既是控制者，也是处理者。对于[托管命令服务](/zh/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)和 AI 聊天从仓库中读取的内容，Rediacc 是处理者。如果组织已接受关于 Rediacc AI 的文本，Anthropic Ireland, Limited 作为 Rediacc 的子处理者答复聊天，Cloudflare, Inc. 负责转交。Rediacc 运营账户服务，它处理成员邮箱、许可记录和审计事件等账户数据，并持有用客户所持密钥加密的配置和托管备份。除非客户在自己的服务器上运行该服务，否则它运行在美国公司 Cloudflare 上。区域选择是永久的：参见[数据区域](/zh/docs/data-regions)。

## 相关内容

- [合规概览](/zh/docs/legal-overview)
- [数据主权](/zh/docs/legal-data-sovereignty)
- [配置存储](/zh/docs/config-storage)
