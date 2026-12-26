---
title: "DORA 服务提供商信息表"
description: "金融实体可直接填入 DORA 信息登记册的提供商资料：法律身份、服务内容、数据所在地、分包商、通知期限和适用法律。"
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 9
language: zh
sourceHash: "46dbdb48d765464a"
sourceCommit: "bf548d2f2d7d72ffdec2bdcb32eeef48f609c509"
---

受 [Regulation (EU) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) 约束的金融实体，通常会把 ICT 第三方服务提供商的相关信息填入其信息登记册（实施条例 (EU) 2024/2956，模板 B_02.02、B_05.01 和 B_05.02）。本表列出 Rediacc 目前实际提供的内容。服务分类、关键性评估和登记册本身仍由金融实体负责。监管要求的对应关系请参阅 [NIS2 与 DORA](/zh/docs/legal-nis2-dora)。

## 提供商身份

| 字段 | 内容 |
|---|---|
| 法定名称 | {{legalName}} |
| 注册国家 | 爱沙尼亚 |
| 登记机构 | {{registerName}} |
| 注册号 | {{registryCode}} |
| EUID | 待与爱沙尼亚商业登记摘录核对确认；可应要求提供 |
| 增值税号 | {{vatNumber}} |
| 注册地址 | {{addressLine1}}, {{addressLine2}}, Tallinn, Harju maakond, 10115, Estonia |
| LEI | 暂无 |

## 服务与数据所在地

### 服务与登记类型

| 服务 | 说明 | 登记服务类型 |
|---|---|---|
| 托管账户服务 | 位于 `<region>.rediacc.cloud` 的账户门户和 API：登录、组织、订阅、许可证签发、加密配置存储、托管备份存储、事件记录、托管命令服务和 AI 助手。 | S19，托管服务 |
| 本地部署软件 | `rdc` CLI 和服务器上的 Rediacc 代理，由金融实体在自己的机器上运行。仓库数据留在这些机器上。 | S13（软件许可），如购买了支持服务，则加上 S03（ICT 项目管理与支持） |

具体适用哪几行，取决于金融实体使用了哪些服务。登记类型只是建议的对应方式，最终由金融实体按自身登记规则决定。

### 本地部署选项

仓库、其 Docker 守护进程和数据都运行在金融实体自己运营的机器上，`rdc` 通过 SSH 连接这些机器。只有当该实体使用[托管命令服务](/zh/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)或 AI 助手时，Rediacc 才会处理运行中仓库的数据。使用托管备份时，它们由 Rediacc 存储，并用客户持有的密钥加密。许可证、配置和备份功能所需的托管账户服务仍为可选。详见[架构](/zh/docs/architecture)和[数据主权](/zh/docs/legal-data-sovereignty)。

### 数据所在地

账户归属于一个区域，并始终保留在该区域。区域在注册时选定，之后无法更改。

| 区域 | 域名 | 位置 | 位置保障 |
|---|---|---|---|
| 欧洲 | `eu.rediacc.cloud` | 欧盟 | 配置、托管备份和审计文件存储处于欧盟司法管辖之下，由 Cloudflare 强制执行。数据库的位置仅为位置提示。 |
| 美国 | `us.rediacc.cloud` | 北美东部 | 位置提示，尽力而为 |
| 亚太 | `asia.rediacc.cloud` | 亚太地区 | 位置提示，尽力而为 |

这里的位置指 Cloudflare 区域，而非具体命名的数据中心。亚太区域的事务性邮件从欧盟端点发出。详情见[数据区域](/zh/docs/data-regions)。

## 分包商与通知期限

### 分包商

该清单与[数据处理协议](/zh/data-processing-agreement)第 7 条一致。所有条目都是 Rediacc 的直接分包商（链条中的第 1 级），数据处理协议没有列出更深层级。

| 分包商 | 国家 | 层级 | 职能 |
|---|---|---|---|
| Cloudflare, Inc. | 美国；全球网络 | 1 | 托管账户门户和 API（Workers）、账户数据库（D1）、由 Rediacc 托管的备份存储和对象存储（R2）、内容分发、DNS、表单的机器人防护（Turnstile）、托管命令服务和 AI 助手的容器，以及活动报告的存储（Analytics Engine）。仅当客户已接受关于 Rediacc AI 的文本时：将 Anthropic 接收的全部内容转交给 Anthropic（AI Gateway），以及不含问题和回答的此类调用日志 |
| Amazon Web Services, Inc.（Amazon Simple Email Service） | 为该账户区域提供服务的 AWS 区域 | 1 | 发送登录链接、通知和发票等事务性邮件 |
| Hostinger | 欧盟（虚拟服务器） | 1 | 接收遥测数据和服务日志的遥测与可观测性端点 |
| Anthropic Ireland, Limited | 爱尔兰；在美国、欧洲、亚洲和澳大利亚处理，在美国存储；出于安全检查、支持和安全事件处理的需要，也在 Anthropic 或其集团开展业务的其他国家处理 | 1 | 仅当客户已接受关于 Rediacc AI 的文本时：使用 AI 模型答复聊天 |

客户接入 AI 助手或自己的 AI 代理的模型提供商不属于分包商，因为是客户选择该提供商并与其订立合同。Rediacc AI 的提供商是分包商，因为由 Rediacc 选择它们并与其订立合同。

### 通知期限

| 事项 | 期限 |
|---|---|
| 新增或更换分包商 | 变更前至少 30 天，通过更新数据处理协议并通知账户邮箱完成。期限内提出合理异议的，可终止受影响的服务，并退还预付费用。对于 Rediacc AI，所有者或管理员接受其文本，即授权文本中列名的两家公司，它们自该时刻起即可开展工作。 |
| 服务条款的重大变更 | 生效前至少 30 天 |
| 价格变更 | 至少在其适用的计费周期开始前 30 天（月度）或 60 天（年度） |
| 终止前纠正重大违约 | 收到文本形式的通知后 30 天 |
| 终止后的账户数据导出 | 30 天内，之后从活跃系统中删除 |
| Rediacc 的安全事件 | 自 Rediacc 获知起算：24 小时内发出预警，72 小时内发出通知。最终报告在通知后一个月内提交；对于被积极利用的漏洞，则在纠正或缓解措施可用后 14 天内提交。参阅[安全事件响应](/zh/docs/security-incident-response)。 |

对于已签署 DORA 补充协议的组织，Rediacc 会尽力在获知后 4 小时内发出首次通告。在指定的后备人员和第二条呼叫通道就绪之前，这只是尽力而为，不是保证。24 小时预警适用于所有组织。

## 适用法律

服务条款受爱沙尼亚共和国法律管辖。在服务条款的争议条款适用的前提下，塔林的哈留县法院（Harju Maakohus）拥有专属管辖权。仲裁条款仅适用于主要营业地位于美国的客户。

## 事件通知与联系方式

### 事件联系人

| 用途 | 联系方式 |
|---|---|
| 安全事件和漏洞报告 | [security@rediacc.com](mailto:security@rediacc.com) |
| 合同、数据保护和分包商相关问题 | [contact@rediacc.com](mailto:contact@rediacc.com) |

Rediacc 的事件通告通过门户和电子邮件发送给受影响组织的所有者和管理员，并通过电子邮件发送给其安全联系人。签署了 DORA 补充协议的，如果组织设置了 DORA 联系地址，该地址也会收到邮件。每份通告都写明 Rediacc 的法定名称和注册代码，供金融实体编写自己的报告。

### 仍由金融实体负责的事项

- 信息登记册及其关键性评估。
- 事件分类，以及向主管机构申报内容的取舍。
- 本表之外的合同条款、测试计划和管理机构信息。
