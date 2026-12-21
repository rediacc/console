---
title: "订阅与许可"
description: "套餐、机器槽位和仓库许可证如何组合在一起，以及如何通过 CLI 检查和刷新许可。"
category: "Guides"
tags:
  - account
subcategory: account
order: 7
language: zh
sourceHash: "723426e0d1bf8f34"
sourceCommit: "b3d6b3f8bfa933a32380980c2750bb31bb002406"
---

# 订阅与许可

许可决定一个订阅涵盖多少台机器，以及是否可以创建、调整大小或备份某个仓库。三个部分相互配合。账户服务器签发许可证并跟踪用量。工作站上的 `rdc` 请求许可证，并通过 SSH 将其安装到机器上。每台机器上的 Rediacc 代理在本地验证已安装的许可证，无需调用账户服务器。

## 两种限制

- **浮动许可证**统计同时处于活动状态的机器数量。机器在创建、复制、迁移或恢复服务器，或续期许可证时占用一个槽位，并在之后 5 小时内继续占用；不改变任何内容的许可证刷新不占用槽位。自 2027 年 1 月 17 日起，每个许可证在一个日历月（UTC）内最多涵盖 5 台不同的机器，在免费提供的套餐上为每个机器槽位 3 台。参见[机器槽位与集群](/zh/docs/subscription-licensing-slots)。
- **仓库许可证**是签名的文件，授权某台机器上的某一个仓库。它们携带套餐限额和到期时间。参见[每种操作需要什么](/zh/docs/subscription-licensing-operations)。

套餐限额来自共享包中的同一张表，并由测试确保[定价页面](/zh/pricing)上浮动许可证和团队的单元格与这张表一致。每个浮动许可证同一时间可激活一台机器。

| 套餐 | 浮动许可证 | 每个许可证的机器数 | 仓库大小 (GB) | 每月设置次数 | 用户 | 仓库 | 每台机器的 CPU | 每个许可证的月价格 (USD) |
|---|---|---|---|---|---|---|---|---|
| 免费许可证 | 1 | 1 | 3 | 0 | 1 | 1 | 16 | 免费 |
| 免费 | 1 | 1 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 | 免费 |
| Professional | 1 至 {{limit:PROFESSIONAL.floatingMax}} | 1 | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} | ${{limit:PROFESSIONAL.monthlyPriceUsd}} |
| Business | 1 至 {{limit:BUSINESS.floatingMax}} | 1 | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} | 不限 | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} | ${{limit:BUSINESS.monthlyPriceUsd}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} 及以上 | 1 | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} | 不限 | 不限 | 不限 | ${{limit:ENTERPRISE.monthlyPriceUsd}} |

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

- [机器槽位与集群](/zh/docs/subscription-licensing-slots)
- [每种操作需要什么](/zh/docs/subscription-licensing-operations)
- [机器上的许可证续期](/zh/docs/subscription-licensing-renewal)
- [许可链与委托](/zh/docs/license-chain)
- [本地部署安装](/zh/docs/on-premise)
