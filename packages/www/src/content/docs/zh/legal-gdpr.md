---
title: "GDPR 合规"
description: "Rediacc 的自托管架构如何对应 GDPR 对数据保护和隐私的要求。"
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 1
language: zh
sourceHash: "cc72407f01ae06dd"
sourceCommit: "b23ade97d4d2052efd21ab0ca4b648e403f25f4c"
---

《通用数据保护条例》（GDPR）规范欧盟境内个人的个人数据如何被收集、处理和存储。全文：[条例 (EU) 2016/679](https://gdpr-info.eu/)。

Rediacc 是自托管的，所以仓库数据保留在客户的机器上，其中包含什么由客户决定。本页把相关条款对应到产品行为。法律责任仍由控制者承担。

## 条款映射

| 条款 | 要求 | Rediacc 功能 |
|---------|-------------|--------------------|
| [第 5 条](https://gdpr-info.eu/art-5-gdpr/)，原则 | 最小化、完整性、保密性 | 分叉在同一台机器上创建，无需网络传输。仓库在静态时使用 LUKS2 加密。 |
| [第 17 条](https://gdpr-info.eu/art-17-gdpr/)，删除权 | 应请求删除个人数据 | `rdc repo delete` 会从机器上移除仓库及其数据。关于备份，请参见下面的“删除”。 |
| [第 25 条](https://gdpr-info.eu/art-25-gdpr/)，设计即保护 | 默认隐私 | 加密始终开启。仓库之间相互隔离。配置存储在客户端加密。 |
| [第 28 条](https://gdpr-info.eu/art-28-gdpr/)，处理者 | 第三方处理 | 仓库数据不会发送给 Rediacc。分叉、克隆和备份操作在客户的机器和所选的目的地上运行。 |
| [第 30 条](https://gdpr-info.eu/art-30-gdpr/)，记录 | 处理活动记录 | 审计日志涵盖身份验证、API 令牌、配置存储操作、许可和机器操作，并可从门户活动页面导出 JSON。 |
| [第 32 条](https://gdpr-info.eu/art-32-gdpr/)，安全 | 适当的技术措施 | 静态加密、每个仓库的隔离、仅限 SSH 的机器访问、限定范围的 API 令牌和可选的双因素认证。 |
| [第 33 条](https://gdpr-info.eu/art-33-gdpr/)，泄露通知 | 72 小时通知 | 事件计时从知悉时起算 72 小时，分阶段的报告会把其字段映射到第 33(3) 条。 |

## 删除

`rdc repo delete` 会移除机器上的仓库卷。有两样东西在它之后仍会留存，除非另行处理：

- **云备份**按其自身的计划到期。加上 `--purge-backups` 可立即删除它们。
- **已归档的配置条目。** 被删除分叉的配置条目在用 `rdc repo admin archive purge` 清除之前一直可以恢复。

其他机器上的副本、其他目的地的备份以及导出文件，仍由客户自行移除。

## 泄露通知

在付费套餐中，事件响应会记录所选仓库的网络流量数据，提供调查时间线，并在宣布事件时启动 24 小时、72 小时和一个月的计时。流量记录显示的是数据量和目的地，而不是内容。泄露是否需要通知，以及提交什么，仍由控制者判断。参见[事件报告](/zh/docs/incident-reports)。

## 非生产副本

生产环境的分叉带有生产数据。Rediaccfile 的 `up()` 钩子可以在分叉之后运行脱敏脚本，例如从数据库中移除个人数据、从会话中移除令牌，使开发副本只保留结构而不含身份信息。Rediacc 不会自动运行这类脚本；它们由客户自己提供。

## 控制者与处理者

对于仓库数据，客户既是控制者，也是处理者。Rediacc 运营账户服务，它处理成员邮箱、许可记录和审计事件等账户数据，并持有自己无法解密的配置存储密文。区域选择是永久的：参见[数据区域](/zh/docs/data-regions)。

## 相关内容

- [合规概览](/zh/docs/legal-overview)
- [数据主权](/zh/docs/legal-data-sovereignty)
- [配置存储](/zh/docs/config-storage)
