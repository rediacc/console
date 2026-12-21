---
title: 账户管理
description: Rediacc 中的组织、成员、角色和团队。
category: Guides
tags:
  - account
subcategory: account
order: 12
language: zh
sourceHash: "39ff740996bdce8e"
sourceCommit: "b3d6b3f8bfa933a32380980c2750bb31bb002406"
---

# 账户管理

注册账户时会自动创建一个组织。组织是机器、仓库、订阅以及受邀协作人员的顶层容器。每个账户只有一个组织，所有团队和资源都归属于它。套餐、计费和许可的说明见[订阅与许可](/zh/docs/subscription-licensing)。

![Registration Flow](/img/account-registration-flow.svg)

## 组织

每个组织都有唯一的名称（默认为所有者的邮箱）、一个订阅，以及一个所有成员自动加入的默认团队。新账户享有 14 天试用期。注册时选择的数据区域不可更改，门户中的区域徽章会显示它。参见[数据区域](/zh/docs/data-regions)。使用 Edge 渠道的账户会在侧边栏看到 Edge 徽章。参见[发布渠道](/zh/docs/release-channels)。

## 套餐限额

每个套餐规定订阅包含的浮动许可证数量，以及由此带来的各项限额。一个浮动许可证同一时间可激活一台机器。机器如何计数，参见[机器槽位与集群](/zh/docs/subscription-licensing-slots)。

| 套餐 | 浮动许可证 | 每个许可证的机器数 | 仓库大小 (GB) | 每月设置次数 | 用户 | 仓库 | 每台机器的 CPU | 每个许可证的月价格 (USD) |
|---|---|---|---|---|---|---|---|---|
| 免费许可证 | 1 | 1 | 3 | 0 | 1 | 1 | 16 | 免费 |
| 免费 | 1 | 1 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 | 免费 |
| Professional | 1 至 {{limit:PROFESSIONAL.floatingMax}} | 1 | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} | ${{limit:PROFESSIONAL.monthlyPriceUsd}} |
| Business | 1 至 {{limit:BUSINESS.floatingMax}} | 1 | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} | 不限 | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} | ${{limit:BUSINESS.monthlyPriceUsd}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} 及以上 | 1 | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} | 不限 | 不限 | 不限 | ${{limit:ENTERPRISE.monthlyPriceUsd}} |

Enterprise 的仓库大小和每月设置次数是默认值，Enterprise 报价可以提高这些值。

## 成员与角色

![Role Hierarchy](/img/account-role-hierarchy.svg)

| 角色 | 权限 |
|---|---|
| 所有者 | 完全控制：计费、所有权转让、全部成员和团队 |
| 管理员 | 邀请和移除成员、管理团队、吊销 API 令牌 |
| 成员 | 查看组织数据、创建 API 令牌、使用所分配的团队 |

只有所有者能管理计费：开通套餐、更改付款方式、升级或取消。取消后，账户会降为免费套餐。

### 邀请成员

1. 在门户中打开 **Organization > Members**。
2. 选择 **Invite** 并输入工作邮箱。
3. 发送邀请。在对方接受之前，邀请一直处于待处理状态。

待处理的邀请也会计入套餐的用户数上限。移除成员时，其 API 令牌和配置存储令牌会立即被吊销。

## 团队

团队用于在组织内划分资源范围。每个组织都从一个默认团队开始。

![Team Structure](/img/account-team-structure.svg)

| 团队角色 | 权限 |
|---|---|
| 团队管理员 | 添加和移除团队成员 |
| 成员 | 使用团队的资源 |

组织所有者和管理员无需加入团队即可访问所有团队。

## 相关内容

- [账户安全与 API](/zh/docs/account-security)
- [订阅与许可](/zh/docs/subscription-licensing)
- [委托证书](/zh/docs/license-chain-delegation)
- [门户通知与邮件通知](/zh/docs/portal-notifications)
