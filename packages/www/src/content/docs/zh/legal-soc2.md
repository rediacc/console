---
title: "SOC 2 合规"
description: "Rediacc 的审计日志、变更工作流程和访问控制如何支持 SOC 2 信任服务标准的证据。"
category: "Legal"
tags:
  - compliance
subcategory: frameworks
order: 2
language: zh
sourceHash: "5a323eb500273464"
sourceCommit: "b23ade97d4d2052efd21ab0ca4b648e403f25f4c"
---

SOC 2 是 AICPA 的鉴证框架。审计员会依据五项信任服务标准测试组织的控制措施是否有效：安全性、可用性、处理完整性、保密性和隐私。参考：[AICPA SOC 2](https://www.aicpa-cima.com/topic/audit-assurance/audit-and-assurance-greater-than-soc-2)。

Rediacc 对自托管工具没有 SOC 2 报告，也无法让组织合规。它提供审计员可以抽样的技术控制措施和证据。

## 标准映射

| 标准 | Rediacc 功能 |
|----------|--------------------|
| 安全性（CC6） | 静态的 LUKS2 加密、通过 SSH 密钥访问机器、每个仓库一个 Docker 守护进程和网络。凭证保留在运维人员的本地配置中。 |
| 可用性（A1） | 使用 `rdc repo push` 和 `rdc repo pull` 的加密备份，以及用于回滚的分叉。参见[备份目标位置](/zh/docs/backup-destinations)。 |
| 处理完整性（PI1） | Rediaccfile 的 `up` 和 `down` 钩子使部署可重复。`rdc repo admin validate` 检查仓库完整性。 |
| 保密性（C1） | 每个仓库的加密和隔离。配置存储在客户端加密，服务器只持有密文。 |
| 隐私（P1-P8） | 仓库数据保留在客户的机器上。加密凭证由客户持有。 |

## 审计追踪

审计日志记录：

- **身份验证。** 登录、登出、密码更改、双因素认证更改和会话吊销。
- **授权。** API 令牌的创建和吊销、角色更改和团队成员关系。
- **配置。** 配置存储的推送和拉取、成员管理和访问失败。
- **许可。** 许可证的签发和订阅更改。
- **机器操作。** 仓库的创建、启动、停止和删除、分叉、备份的推送和拉取、文件同步以及终端会话。

组织管理员在门户活动页面按类型和日期筛选，并导出 JSON 供自己的工具使用。参见[账户安全](/zh/docs/account-security)。

## 变更管理

分叉为从生产状态出发的变更提供了可审查的路径。

1. 用 `rdc repo fork` 分叉生产仓库。
2. 在分叉上应用并测试更改。
3. 用 `rdc repo promote` 提升该分叉。

这些机器操作会连同时间戳和执行者身份一起记录在审计日志中。批准和审查步骤属于组织自己的流程，因为日志显示的是做了什么，而不是是否获得批准。

## 访问控制

- **机器。** SSH 密钥认证。
- **API 令牌。** 限定范围的权限和可选的 IP 绑定。成员离开团队时令牌会被吊销。
- **仓库。** 有权访问某个仓库，并不意味着有权访问同一台机器上的另一个仓库。
- **配置存储。** 轮换的令牌和立即生效的成员吊销。参见[配置存储](/zh/docs/config-storage)。

## 相关内容

- [合规概览](/zh/docs/legal-overview)
- [安全模型](/zh/docs/security-model)
- [仓库](/zh/docs/repositories)
