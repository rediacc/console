---
title: 账户管理
description: Rediacc 中的组织、成员、角色和团队。
category: Guides
tags:
  - account
subcategory: account
order: 12
language: zh
sourceHash: "150de50f3b9d6cab"
sourceCommit: "612c7de65eaa8450b73331c1b75d83ba6e9d26a2"
---

# 账户管理

注册账户时会自动创建一个组织。组织是机器、仓库、订阅以及受邀协作人员的顶层容器。每个账户只有一个组织，所有团队和资源都归属于它。方案、计费和许可的说明见[订阅与许可](/zh/docs/subscription-licensing)。

![Registration Flow](/img/account-registration-flow.svg)

## 组织

每个组织都有唯一的名称（默认为所有者的邮箱）、一个订阅，以及一个所有成员自动加入的默认团队。新账户从免费方案开始。注册时选择的数据区域不可更改，门户中的区域徽章会显示它。参见[数据区域](/zh/docs/data-regions)。

## 方案限额

每个方案规定订阅包含的许可证数量，以及由此带来的各项限额。一个许可证最多覆盖 5 台机器。机器如何计数，参见[机器与集群](/zh/docs/subscription-licensing-slots)。

| 方案 | 许可证 | 机器 | 仓库大小 (GB) | 每月设置次数 | 用户 | 仓库 | 每台机器的 CPU |
|---|---|---|---|---|---|---|---|
| 免费许可证 | 1 | 不限数量 | 3 | 0 | 1 | 1 | 16 |
| 免费 | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | 1 至 {{limit:PROFESSIONAL.floatingMax}} | 每个许可证 5 台 | {{limit:PROFESSIONAL.repoSizeGb}} | 每个许可证 {{limit:PROFESSIONAL.issuancesPerMonth}} | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | 1 至 {{limit:BUSINESS.floatingMax}} | 每个许可证 5 台 | {{limit:BUSINESS.repoSizeGb}} | 每个许可证 {{limit:BUSINESS.issuancesPerMonth}} | 不限 | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} 及以上 | 每个许可证 5 台 | {{limit:ENTERPRISE.repoSizeGb}} | 每个许可证 {{limit:ENTERPRISE.issuancesPerMonth}} | 不限 | 不限 | 不限 |

Enterprise 的仓库大小和每月设置次数是默认值，Enterprise 报价可以提高这些值。价格见[定价页面](/zh/pricing)。

## 成员与角色

![Role Hierarchy](/img/account-role-hierarchy.svg)

| 角色 | 权限 |
|---|---|
| 所有者 | 完全控制：计费、所有权转让、全部成员和团队 |
| 管理员 | 邀请和移除成员、管理团队、吊销 API 令牌 |
| 成员 | 查看组织数据、创建 API 令牌、使用所分配的团队 |

只有所有者能管理计费：开通方案、更改账单资料、升级或取消。取消后的方案会持续到已付款周期结束，之后账户转为免费方案。参见[取消与撤回](/zh/docs/subscription-licensing#cancelling-and-withdrawing)。

### 邀请成员

1. 在门户中打开 **Organization > Members**。
2. 在**邀请成员**下输入工作邮箱。
3. 选择**发送邀请**。在对方接受之前，邀请一直处于待处理状态。

待处理的邀请也会计入方案的用户数上限。移除成员时，其 API 令牌和配置存储令牌会立即被吊销。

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
