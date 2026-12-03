---
title: 管理门户
description: Rediacc 管理门户中仅限 root 的页面各有什么用途，涵盖仪表板、订阅、客户、AI 额度和发票。
category: Guides
tags:
  - account
subcategory: account
order: 16
language: zh
sourceHash: "baa85db010a4abe1"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# 管理门户

管理门户是 Web 门户中仅限 root 的部分，位于 **/account/admin** 下。它面向账户服务器的运营者：托管服务由 Rediacc 运营，本地部署则由其 root 用户运营，两者提供相同的页面。客户和合作伙伴永远看不到它。本页介绍安装、订阅和客户管理。合作伙伴管理以及联系、反馈和新闻通讯页面各有专门的页面。

## 安装与订阅

| 页面 | 路径 | 用途 |
|---|---|---|
| 仪表板 | `/account/admin` | 客户、订阅和机器数量，按套餐和状态划分的订阅，以及最新的机器激活记录。检查服务健康状况的第一站 |
| 活动 | `/account/admin/activity` | 整个安装范围的事件日志。可按类别、类型、客户 ID 和订阅 ID 筛选，并打开 **View details** 查看事件 |
| 订阅 | `/account/admin/subscriptions` | 所有订阅及其客户、套餐、状态、机器数量和到期时间。支持搜索、筛选、**View**、**Create New** 和删除 |
| 新建订阅 | `/account/admin/subscriptions/new` | 为在结账流程之外达成的交易手动签发订阅：客户邮箱或 ID、类型（订阅、试用或永久）、最大激活数和可选的到期时间 |
| 订阅详情 | `/account/admin/subscriptions/:id` | 套餐、功能、资源限额、每月签发计数器，以及已激活的机器和最近一次签到。**Edit** 更改限额，**Delete** 删除订阅 |

## 客户与支持

位于 **/account/admin/customers/:id** 的客户页面显示注册详情、角色和订阅。**Unlock Account** 可解除登录锁定。控制台审计设置可让客户的审计历史从选定日期起可见，与套餐无关。

**/account/admin/name-changes** 页面用于审核成员提交的显示名称申请。**Approve** 立即应用该名称。**Reject** 需要填写成员可见的备注。

## AI 额度

**/account/admin/ai-credits** 页面用于控制 Rediacc AI 服务。

1. 用全局开关为所有组织暂停或恢复 AI。
2. 按组织查看余额，并使用 **Block AI** 或 **Unblock AI**。
3. 选择 **Grant credits** 添加一笔额度，填写数量、付款凭证和以月为单位的有效期。额度可以退款。

## 发票

**/account/admin/invoices** 页面归档所有客户的发票，并显示发票数量、已付发票和收入。可按发票编号搜索，按状态（已付、未付、作废或无法收款）筛选，并用 **Regenerate PDF** 重新生成文档。

## Root API 令牌

**/account/admin/root-tokens** 页面为从一个绑定 IP 以 root 身份行动的代理签发 root 范围的令牌，并受 TOTP 会话保护。

1. 输入名称和以天为单位的有效期，然后创建令牌。
2. 复制密钥。它只显示一次。
3. 如果已达到有效令牌数量上限，请先吊销一个未使用的令牌，再签发新的。

表格显示绑定的 IP、最近使用时间和到期时间，**Revoke** 可结束令牌。

## 相关内容

- [合作伙伴管理](/zh/docs/admin-portal-partners)
- [联系、反馈与新闻通讯管理](/zh/docs/admin-portal-inbox)
- [许可链与委托](/zh/docs/license-chain)
- [本地部署安装](/zh/docs/on-premise)
- [安全事件响应](/zh/docs/security-incident-response)
- [配置存储](/zh/docs/config-storage)
