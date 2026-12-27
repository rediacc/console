---
title: "CCPA 合规"
description: "Rediacc 的自托管模型如何满足《加州消费者隐私法》对消费者数据保护的要求。"
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 4
language: zh
sourceHash: "813b8c341844a949"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

《加州消费者隐私法》(CCPA) 是一部州法律，赋予加州消费者对其个人信息的权利，包括知晓收集了哪些数据的权利、删除数据的权利以及选择退出数据出售的权利。

参考: [加州总检察长，CCPA](https://oag.ca.gov/privacy/ccpa)

## 消费者权利映射

CCPA 侧重于与个人信息相关的消费者权利。Rediacc 是部署在您基础设施上的自托管工具，而非收集或出售消费者数据的第三方服务。下表展示了 Rediacc 如何支持您的组织遵守 CCPA。

| CCPA 权利 | 要求 | Rediacc 功能 |
|----------|------|-------------|
| 知情权 (1798.100) | 披露所收集数据的类别和用途 | 审计日志跟踪所有数据操作。自托管：您的组织保持对每个仓库中数据的完全可见性。 |
| 删除权 (1798.105) | 应请求删除消费者的个人信息 | `rdc repo delete` 会停止应用，并在至少 7 天后移除其加密卷。如需不经这段等待就擦除，由人在终端中添加 `--now`。被删除的 Fork 会立即移除。[删除](/zh/docs/legal-gdpr#erasure)一节列出了在被处理之前会一直保留的副本。 |
| 选择退出权 (1798.120) | 不出售或共享个人信息 | 仓库数据保留在您的服务器上。Rediacc 收到这些数据的形式仅限于：您使用 Rediacc 托管的备份存储时的加密备份，以及您使用托管命令服务和 AI 聊天时这两者读取的内容。Rediacc 不出售个人信息。配置存储在客户端加密，因此其服务器无法读取。 |
| 数据安全 (1798.150) | 实施合理的安全措施 | 每个仓库的 AES-256 静态加密、网络隔离、仅 SSH 访问、隔离的 Docker daemon、审计日志。配置存储在客户端加密。 |

## 服务提供商身份

Rediacc 无法访问您仓库中的消费者数据，但您使用[托管命令服务](/zh/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)和 AI 聊天时它们读取的内容除外。您的 IT 团队在您自己的基础设施上运行 Rediacc。但如[隐私政策](/zh/privacy-policy)所述，Rediacc 公司会收到账户数据、许可证数据和遥测数据；如果您使用其托管存储，还会收到加密的配置和备份。含义如下：

- 在不使用托管命令服务和 AI 聊天的情况下，Rediacc 不处理客户机器上的仓库数据
- 对于配置存储和备份存储、托管命令服务和 AI 聊天等托管服务，适用[数据处理协议](/zh/data-processing-agreement)
- 您的 CCPA 义务在您的组织与消费者之间

## 数据清单

每个 Rediacc 仓库都是具有唯一 GUID 的独立加密数据单元。您可以精确盘点数据所在位置：

- `rdc machine status <machine> --repositories` 列出机器上所有仓库及其大小和挂载状态
- 每个仓库在文件系统、网络和容器级别均实现隔离
- Fork 关系被跟踪，因此您可以识别数据集的所有副本

CCPA 要求数据映射。Rediacc 的仓库模型提供了这一功能：每个数据集一个 GUID，可按机器枚举，Fork 谱系被跟踪。
