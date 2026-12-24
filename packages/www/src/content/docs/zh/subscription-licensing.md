---
title: "订阅与许可"
description: "套餐、机器和仓库许可证如何组合在一起，以及如何通过 CLI 检查和刷新许可。"
category: "Guides"
tags:
  - account
subcategory: account
order: 7
language: zh
sourceHash: "f6db5aca9d764765"
sourceCommit: "fbfd598a3b52a1d50ac4f84ee4ff5f6b23a50839"
---

# 订阅与许可

许可决定一个订阅涵盖多少台机器，以及是否可以创建、调整大小或备份某个仓库。三个部分相互配合。账户服务器签发许可证并跟踪用量。工作站上的 `rdc` 请求许可证，并通过 SSH 将其安装到机器上。每台机器上的 Rediacc 代理在本地验证已安装的许可证，无需调用账户服务器。

## 两种限制

- **许可证**覆盖机器：每个许可证同时最多 5 台。新增的机器在前 7 天免费。参见[机器与集群](/zh/docs/subscription-licensing-slots)。
- **仓库许可证**是签名的文件，授权某台机器上的某一个仓库。它们携带套餐限额和到期时间。参见[每种操作需要什么](/zh/docs/subscription-licensing-operations)。

套餐限额来自共享包中的同一张表，并由测试确保[定价页面](/zh/pricing)上浮动许可证和团队的单元格与这张表一致。

| 套餐 | 浮动许可证 | 机器 | 仓库大小 (GB) | 每月设置次数 | 用户 | 仓库 | 每台机器的 CPU |
|---|---|---|---|---|---|---|---|
| 免费许可证 | 1 | 不限数量 | 3 | 0 | 1 | 1 | 16 |
| 免费 | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | 1 至 {{limit:PROFESSIONAL.floatingMax}} | 每个许可证 5 台 | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | 1 至 {{limit:BUSINESS.floatingMax}} | 每个许可证 5 台 | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} | 不限 | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} 及以上 | 每个许可证 5 台 | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} | 不限 | 不限 | 不限 |

Enterprise 的仓库大小和每月设置次数是默认值，Enterprise 报价可以提高这些值。

## 仓库命令如何获得许可

1. 用 `rdc auth login` 登录。
2. 运行 `rdc repo create` 或 `rdc repo up` 等仓库命令。
3. 如果所需的许可证缺失或已过期，`rdc` 会向账户服务器请求新的许可证。
4. `rdc` 把签名的许可证写入机器，机器在本地验证之后，操作才会继续。

在交互式终端中，第一个发现没有许可证的受许可操作会发起授权交接：CLI 打印一个 URL，尝试打开浏览器，并在批准之后重试一次。非交互式环境从不等待浏览器。它们需要使用限定范围的令牌：

```bash
printf '%s' "$REDIACC_TOKEN" | rdc auth login --token -
```

在环境中设置 `REDIACC_TOKEN` 和 `REDIACC_ACCOUNT_SERVER` 同样可行。请把令牌的范围限定在自动化所需的操作上。工作站和服务器的划分见 [CLI 与服务器代理](/zh/docs/rdc-vs-renet)。

<a id="license-check"></a>

## 许可证检查发送的内容

创建、复制、迁移或恢复应用时，`rdc` 会向账户服务器请求许可证。机器会自行续期，大约每 30 天一次，副本大约每 4 天一次。运行中的应用从不需要这种联系。

| 发送内容 | 用途 | 保存时间 |
|---|---|---|
| 机器代码：硬件 ID、系统 ID 和网卡地址的哈希 | 将许可证绑定到机器并统计机器 | 最后一次使用后 13 个月 |
| CPU 数量 | 核对套餐的机器规格 | 400 天 |
| 应用及其原始应用的 ID、是原始应用还是副本，以及所请求的大小 | 签发正确的许可证 | 在许可证历史中保存至该应用最后一个许可证之后 13 个月；如果没有为该应用记录组织，则与历史保存同样久。其余 400 天 |
| 应用 ID，与其所属组织一起存储 | 随时恢复客户自己的数据，并防止滥用 | 只要账户存在；之后 24 个月仅保存不含账户的 ID 校验和。使用 Free License 时，ID 没有结束日期：每个应用一个此类许可证 |
| 存储的 ID | 将许可证绑定到该存储 | 400 天 |
| 对于不是单个加密磁盘的应用（例如 Kubernetes）：存储的类型、大小、更改时间和访问权限。其他应用：加密磁盘的 ID | 发现在别处使用的许可证 | 不保存 |
| 已登录的账户 | 了解是谁发出的请求 | 400 天 |
| 是新工作还是恢复，以及属于哪个应用 | 恢复从不等待 | 不保存 |
| `rdc` 是否在为 AI 智能体运行 | 将机器记录为智能体的机器 | 与机器记录同样久 |
| 续期时，当前许可证或其日期 | 证明续期，并跳过尚未到期的部分 | 不保存 |
| `rdc` 的版本 | 拒绝过旧的版本 | 不保存。使用 Free License 时，与同意记录一起保存 3 年 |
| 仅限 Free License：对条款的同意 | 证明 | 3 年 |

IP 地址不会随许可证保存。对于 Free License，会将用密钥计算的 IP 地址哈希保存 72 小时。

许可证请求不包含机器和应用的名称，也不包含文件内容。此外，`rdc` 会写入你所在组织的[活动日志](/zh/docs/account-security-activity)：机器和应用的名称、命令、其结果和错误文本，保存三个月。使用[你自己的账户服务器](/zh/docs/on-premise)时，机器只与该服务器通信。

## 试用与免费套餐兜底

新注册的用户会开始为期 14 天的 Professional 或 Business 免费试用。注册时会收集信用卡，首次扣款只在试用结束时发生，所以在此之前取消不会产生任何费用。每位客户只有一次试用。

免费套餐（无需付费的注册账户）是长期存在的底线，不作为注册选项提供。当订阅结束时，账户会落到这里：取消的试用、取消的付费套餐或失败的付款。在试用模式出现之前创建的账户保留其免费套餐访问权限。订阅结束之后，运行中的仓库继续工作。哪些会停止以及何时停止，请参见[每种操作需要什么](/zh/docs/subscription-licensing-operations)。

使用 Edge 渠道的账户运行在限额翻倍的免费套餐上，无法购买付费套餐。参见[发布渠道](/zh/docs/release-channels)。

## 检查和刷新许可证

显示订阅状态，或某一台机器的状态：

```bash
rdc plan status
rdc plan status -m <machine>
```

刷新机器上某个仓库的许可证：

```bash
rdc plan refresh -m <machine> --repo <repo>
```

`--repo` 引用必须能在本地的 `rdc` 配置中解析。在机器上找到但配置中缺失的仓库会被报告为失败。要了解已安装许可证的详情（包括续期状态），请运行 `rdc machine status <machine> --licenses`。

## 评估许可

账户设置的“试用”标签页（**/account/eval-licenses**）列出颁发给该组织的评估许可，通常由运行概念验证的 Rediacc 合作伙伴颁发。每一行显示版本、签发日期、到期时间及剩余天数和状态。**Download** 保存有效评估的许可证文件，过期后会被禁用。到期是硬性停止。邮件告警遵循[门户通知与邮件通知](/zh/docs/portal-notifications)中的评估到期偏好设置。

## 相关内容

- [机器与集群](/zh/docs/subscription-licensing-slots)
- [每种操作需要什么](/zh/docs/subscription-licensing-operations)
- [机器上的许可证续期](/zh/docs/subscription-licensing-renewal)
- [许可链与委托](/zh/docs/license-chain)
- [本地部署安装](/zh/docs/on-premise)
