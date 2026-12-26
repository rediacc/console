---
title: "数据主权"
description: "Rediacc 的自托管架构如何支持全球各司法管辖区的数据驻留和主权要求。"
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 7
language: zh
sourceHash: "3326dac0ddf1fdf6"
sourceCommit: "21963d4f18e02ccb192010cbfe0da54c7bfd291c"
---

许多国家要求个人数据在本国境内存储和处理，或限制向境外传输。Rediacc 中的仓库数据保留在客户选择的机器上，所以把这些机器放在所要求的司法管辖区，数据就留在那里。分叉在同一台机器上创建，备份会发送到 Rediacc 的托管存储，或客户配置的目的地。

本页列出相关的法律。某个具体部署是否满足某项法律，取决于机器和备份目的地所在的位置，这由客户决定。

## 自托管带来的变化

| 属性 | 托管式 SaaS | 自托管 Rediacc |
|----------|-------------|---------------------|
| 仓库数据的位置 | 提供商的数据中心 | 客户的机器 |
| 仓库数据的跨境传输 | 取决于提供商 | 运行中的数据没有，[托管命令服务](/zh/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)和 AI 聊天读取的内容除外。使用 Rediacc AI 时，聊天会发送给 Anthropic，它可以在美国、欧洲、亚洲和澳大利亚处理这些聊天，并在美国存储数据。备份发送到账户所在区域，或客户选择的目的地 |
| 加密凭证 | 通常由提供商管理 | 保存在客户的配置中 |
| 预发布副本 | 可能脱离客户的控制 | 同一台机器上的分叉 |

## 不在本地的内容

Rediacc 账户服务（门户、许可、审计日志、可选的配置存储）由 Rediacc 托管在注册时选择的区域。它保存的是账户数据、加密的配置数据块，以及在您使用 Rediacc 托管的备份存储时的加密备份。它无法读取其中的仓库数据。[托管命令服务](/zh/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)和 AI 聊天则不同：它们在工作期间以可读形式处理命令、命令的输出以及它们读取的内容。每种数据类型存放在哪里，以及哪些位置有保证、哪些是尽力而为，请参见[数据区域](/zh/docs/data-regions)。

除非客户在自己的服务器上运行该服务，否则它运行在美国公司 Cloudflare 上。在 EU 区域，配置、托管备份和审计文件存储在欧盟。配置和备份用客户持有的密钥加密；账户数据在 Cloudflare 处可读。任何带账户的方案都可以改为在自己的服务器上运行账户服务：参见[本地部署安装](/zh/docs/on-premise)。这样的服务器需要由 Rediacc 签名的证书。证书过期后，机器不再接受该服务器新签发或续期的许可证。仓库的复制和迁移也要等到续期后才能进行。运行中的应用继续运行。

## 司法管辖区

每个条目都指明了法律，以及自托管所能应对的规则类型。依赖它之前，请核对现行文本。

| 司法管辖区 | 法律 | 相关规则 |
|--------------|-----|---------------|
| 欧盟 | [GDPR](https://gdpr-info.eu/) | 向欧盟/欧洲经济区以外传输需要传输机制。参见 [GDPR 合规](/zh/docs/legal-gdpr)。 |
| 中国 | [PIPL](http://www.npc.gov.cn/npc/c30834/202108/a8c4e3672c74491a80b53a172bb753fe.shtml) | 跨境传输可能需要安全评估。 |
| 巴西 | [LGPD](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm) | 安全措施以及对国际传输的限制。 |
| 印度 | [DPDP Act, 2023](https://www.meity.gov.in/content/digital-personal-data-protection-act-2023) | 政府可以限制向其指定国家的传输。 |
| 土耳其 | [KVKK](https://kvkk.gov.tr/en/) | 国际传输受到限制。 |
| 韩国 | [PIPA](https://www.pipc.go.kr/eng/index.do) | 对存储和传输中的个人数据加密。 |
| 日本 | [APPI](https://www.ppc.go.jp/en/legal/) | 传输要求接收方提供充分的保护。 |
| 澳大利亚 | [Privacy Act 1988](https://www.legislation.gov.au/C2004A03712/latest/text) | 关于境外披露的 APP 8 和关于安全的 APP 11。 |
| 阿拉伯联合酋长国 | [Federal Decree-Law 45/2021](https://u.ae/en/about-the-uae/digital-uae/data/data-protection-laws) | 安全措施以及受限的传输。 |
| 沙特阿拉伯 | [PDPL](https://sdaia.gov.sa/en/SDAIA/about/Documents/Personal%20Data%20English%20V2.pdf) | 传输限制以及本地化期望。 |
| 新加坡 | [PDPA](https://sso.agc.gov.sg/Act/PDPA2012) | 合理的安全措施和传输限制。 |
| 俄罗斯 | [Federal Law 242-FZ](https://pd.rkn.gov.ru/) | 俄罗斯公民的个人数据存储在俄罗斯境内的服务器上。 |

对于要求加密或安全措施的法律，每个仓库的静态加密和每个仓库的隔离是 Rediacc 提供的技术措施。

## 让数据留在司法管辖区内

1. 在所要求的国家或地区运行机器。
2. 把备份目的地指向同一司法管辖区内的存储。参见[备份目标位置](/zh/docs/backup-destinations)。
3. 选择与法律要求相符的账户区域。这个选择是永久的。

## 相关内容

- [合规概览](/zh/docs/legal-overview)
- [数据区域](/zh/docs/data-regions)
- [GDPR 合规](/zh/docs/legal-gdpr)
