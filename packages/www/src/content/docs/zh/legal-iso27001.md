---
title: "ISO 27001 合规"
description: "Rediacc 如何对应 ISO 27001 附录 A 中关于资产管理、密码学、备份、日志和网络安全的控制措施。"
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 5
language: zh
sourceHash: "b908cd695dff320c"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

ISO/IEC 27001:2022 是信息安全管理体系（ISMS）的国际标准。参考：[ISO/IEC 27001:2022](https://www.iso.org/standard/27001)。

Rediacc 是 ISMS 技术控制措施中的一个组成部分。它并不涵盖所有控制措施，也不为组织提供认证。下表映射了它所支持的控制措施。

## 附录 A 映射

2022 版把附录 A 分为组织、人员、物理和技术控制措施。下面的标签是控制措施的主题名称。

| 控制主题 | Rediacc 功能 |
|---------------|--------------------|
| 资产清单 | 每个仓库都有唯一的 GUID。`rdc machine status <machine> --repositories` 会列出机器上的仓库。 |
| 密码学 | 每个仓库都使用自己的密钥进行静态加密。远程操作通过 SSH 运行。配置存储在客户端加密。 |
| 访问控制 | SSH 密钥、带 IP 绑定和团队范围的 API 令牌，以及可选的双因素认证。 |
| 备份 | 使用 `rdc repo push` 和 `rdc repo pull` 备份到加密的目的地。`rdc repo admin validate` 检查完整性。参见[备份目标位置](/zh/docs/backup-destinations)。 |
| 日志与监控 | 审计日志记录身份验证、API 令牌、配置存储、许可和机器操作。`rdc machine status` 显示机器健康状况。 |
| 网络安全 | 每个仓库有一个 Docker 守护进程和网络，所以仓库之间不会相互通信。 |
| 安全开发 | 分叉提供与生产一致的测试环境。分叉仍然包含生产数据，除非经过脱敏。 |

## 资产管理

每个仓库都是一项独立的资产：

- 它在创建时被分配一个 GUID。
- `rdc machine status <machine> --repositories` 显示每台机器上的仓库。
- 分叉关系记录了克隆环境的来源。

## 变更管理

分叉工作流程适合变更流程：

1. **分叉。** `rdc repo fork` 复制生产仓库。
2. **测试。** 在分叉上应用并验证更改。
3. **提升。** `rdc repo promote` 把分叉换入生产。
4. **审计。** 审计日志以时间戳和执行者身份记录每项操作。

审计日志显示做了什么，而不是更改是否获得批准。批准仍属于组织自己的流程。

## 监控

- 审计日志导出可支持定期的安全审查。
- `rdc machine status <machine> --system` 显示机器健康状况。
- `rdc repo admin validate` 在意外关机或备份之后验证仓库的完整性。

## 相关内容

- [合规概览](/zh/docs/legal-overview)
- [架构](/zh/docs/architecture)
- [仓库](/zh/docs/repositories)
