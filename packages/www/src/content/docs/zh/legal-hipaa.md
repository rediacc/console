---
title: "HIPAA 合规"
description: "Rediacc 的加密和隔离架构如何对应 HIPAA 对保护健康信息的保障措施要求。"
category: "Legal"
tags:
  - compliance
  - security
subcategory: regulations
order: 3
language: zh
sourceHash: "25d5c42c279aecac"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

《健康保险流通与责任法案》（HIPAA）为受保实体及其业务伙伴所持有的受保护健康信息（PHI）设定了美国的保护标准。全文：[Public Law 104-191](https://www.govinfo.gov/content/pkg/PLAW-104publ191/html/PLAW-104publ191.htm)。

Rediacc 提供技术保障措施。HIPAA 合规还需要政策、风险分析、培训和协议，这些是任何软件都无法提供的。

## 技术保障措施

| 要求 | 引用 | Rediacc 功能 |
|-------------|-----------|--------------------|
| 访问控制 | 45 CFR 164.312(a) | SSH 密钥认证、带 IP 绑定的限定范围 API 令牌，以及仓库之间的隔离。 |
| 审计控制 | 45 CFR 164.312(b) | 审计日志涵盖身份验证、API 令牌、配置存储、许可和机器操作，支持按用户和按团队审查以及 JSON 导出。 |
| 完整性 | 45 CFR 164.312(c) | 分叉会在更改之前保留原始数据的副本。`rdc repo admin validate` 检查加密仓库、其文件系统及其配置。 |
| 加密 | 45 CFR 164.312(a)(2)(iv) | 每个仓库都使用自己的密钥进行静态加密。配置存储在客户端加密。 |
| 传输安全 | 45 CFR 164.312(e) | 远程操作通过 SSH 运行，备份传输的是加密卷。 |

## 管理和物理保障措施

| 要求 | Rediacc 功能 |
|-------------|--------------------|
| 工作人员访问 | 限定范围的 API 令牌和基于团队的访问，团队成员被移除时令牌会被吊销。 |
| 安全事件 | 对于其涵盖的操作，审计日志会记录谁做了什么。付费方案的流量记录显示数据量和目的地而不是内容，正在计划中，在 Rediacc 托管的账户上尚不可用。不会生成针对 HIPAA 的专门报告。 |
| 应急计划 | 使用 `rdc repo push` 和 `rdc repo pull` 进行加密的多目的地备份，并使用分叉进行恢复。 |
| 设施和设备安全 | 机器由客户控制。未挂载的仓库是一个加密卷，没有凭证就无法读取。 |

## 业务伙伴协议

Rediacc 软件运行在客户的基础设施上，仓库数据不会经过 Rediacc 的系统，托管备份除外，它们用客户持有的密钥加密；客户使用[托管命令服务](/zh/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)和 AI 聊天时，这两者读取的内容也除外。Rediacc 本身不提供 BAA。不得将 Rediacc AI 用于健康数据。通常需要与基础设施提供商（例如云或托管机房主机）签订 BAA。

可选的配置存储通过 Rediacc 的账户服务器同步客户端加密的配置，账户服务器无法解密它们。Rediacc 的账户服务是否需要 BAA，取决于组织在其中存储了什么。请不要把 PHI 放进配置条目、仓库名称和标签，并向法律顾问确认立场。

## 开发副本

PHI 仓库的分叉包含 PHI。Rediaccfile 的 `up()` 钩子可以在分叉之后运行组织自己的脚本，以移除 PHI 和令牌。Rediacc 本身不会对数据去标识化，所以请在开发人员使用该副本之前核实结果。

## 相关内容

- [合规概览](/zh/docs/legal-overview)
- [配置存储](/zh/docs/config-storage)
- [安全模型](/zh/docs/security-model)
