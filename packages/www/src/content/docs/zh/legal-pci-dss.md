---
title: "PCI DSS 合规"
description: "Rediacc 的加密、每仓库隔离和审计日志如何对应 PCI DSS 的要求。"
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 6
language: zh
sourceHash: "9b62d022863d0938"
sourceCommit: "21963d4f18e02ccb192010cbfe0da54c7bfd291c"
---

PCI DSS v4.0.1 适用于任何存储、处理或传输持卡人数据的组织。参考：[PCI Security Standards Council](https://www.pcisecuritystandards.org/document_library/)。

Rediacc 是基础设施工具，并不是经过 PCI 认证的服务。它的仓库隔离和加密可以缩小持有持卡人数据的系统范围。范围界定、证据和评估仍是组织与其评估员的工作。

## 要求映射

| 要求 | Rediacc 功能 |
|-------------|--------------------|
| 要求 1，网络安全控制 | 每个仓库运行在自己的 Docker 守护进程和网络中，不同仓库的容器之间不会通信。 |
| 要求 2，安全配置 | Rediaccfile 生命周期钩子使配置可复现。加密凭证是随机生成的。 |
| 要求 3，保护存储的账户数据 | 每个仓库都使用自己的密钥进行静态加密。 |
| 要求 4，保护传输中的数据 | 远程操作通过 SSH 运行，备份传输的是加密卷。 |
| 要求 6，安全开发 | 分叉提供与生产没有连接的测试环境。分叉仍包含生产数据，所以请对其脱敏，或将其视为在范围内。 |
| 要求 7，限制访问 | 有权访问某个仓库并不意味着有权访问另一个仓库。SSH 密钥认证。 |
| 要求 8，识别和认证 | SSH 密钥、带 IP 绑定的限定范围 API 令牌、可选的双因素认证。 |
| 要求 9，物理访问 | 机器由客户控制。加密卷没有凭证就无法读取。 |
| 要求 10，记录和监控 | 审计日志记录身份验证、API 令牌、配置存储、许可和机器操作，可按用户、团队、类型和日期筛选，并支持 JSON 导出。 |
| 要求 12.8，第三方提供商 | Rediacc 不处理仓库数据，但它以加密方式存储的托管备份，以及组织使用[托管命令服务](/zh/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)和 AI 聊天时它们读取的内容除外。 |

## 网络分段

对每个仓库来说，隔离是默认状态，而不是需要维护的一套防火墙规则。处理支付的仓库有自己的 Docker 守护进程和网络，与同一台机器上的其他应用分开。

这种分段对某个具体的持卡人数据环境是否满足要求 1，由评估员决定。主机层面的控制措施、机器自身的防火墙以及对机器的访问，都在仓库边界之外。

## 范围

自托管可以通过以下方式缩小范围：

- 通过 Rediacc 的持卡人数据流中没有云提供商。
- 加密凭证保存在客户的配置中。
- 物理安全由客户管理。

Rediacc 的账户服务处理的是账户和许可数据，而不是仓库内容。请不要把持卡人数据放进配置存储条目、仓库名称和标签。

## 相关内容

- [合规概览](/zh/docs/legal-overview)
- [架构](/zh/docs/architecture)
- [账户安全](/zh/docs/account-security)
