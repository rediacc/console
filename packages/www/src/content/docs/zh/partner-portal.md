---
title: 合作伙伴门户
description: 加入 Rediacc 合作伙伴计划，管理合作伙伴团队和资料，并获得认证。
category: Guides
tags:
  - account
subcategory: account
order: 15
language: zh
sourceHash: "bb7fd0f2e7b2f0e9"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# 合作伙伴门户

合作伙伴门户是 Web 门户中面向 Rediacc 合作伙伴计划成员的部分，位于 **/account/partner** 下。它涵盖加入计划、获得认证、管理客户和评估许可，以及登记商机和构建报价。同时属于该计划和普通账户的人，在登录时选择其中一个，并可从侧边栏切换。计划之外的账户会看到需要合作伙伴访问权限的提示。客户、商机和报价的说明见[合作伙伴的客户、商机与报价](/zh/docs/partner-portal-customers)。

## 加入计划

1. 打开邀请邮件中的链接。它会跳转到 **/account/partner/invite/accept**。
2. 该链接会加入合作伙伴组织，并继续进入门户。

缺少令牌、已过期或已被使用的链接会显示说明。合作伙伴管理员可以发送新的邀请。

## 仪表板、团队和资料

| 页面 | 路径 | 用途 |
|---|---|---|
| 仪表板 | `/account/partner` | 等级进度及下一等级的要求、证书在 30 天内到期时的警告、最近的商机、成就和练习连续天数 |
| 团队 | `/account/partner/team` | 成员和待处理的邀请。合作伙伴管理员可以通过工作邮箱 **Invite member**、**Remove** 成员以及 **Cancel** 邀请。其他成员只能查看列表 |
| 公开资料 | `/account/partner/profile` | 公开的“寻找合作伙伴”目录中的条目。是否列出由合作伙伴自行选择。字段包括显示名称、说明、徽标 URL、国家、语言和服务。**Save listing** 会保存它们 |

每个条目都由管理员批准，更改任何公开字段都会使其退回重新审批。只有合作伙伴管理员可以编辑。

## 获得认证

1. 打开 **/account/partner/study**。三个方向（销售、技术和集群）都是由多个模块组成的序列。
2. 打开一个模块。其课程包含互动活动，所有活动都尝试过后，**Mark complete** 才会解锁。
3. 完成一个方向的所有模块后，下一步就是 **Take the exam**。
4. 打开 **/account/partner/exam/:track** 并选择 **Start exam**。考试共 20 道题，限时 30 分钟。**Submit exam** 会评分。
5. 得分 10 分或以上为通过，并签发标准证书。得分 17 分或以上则签发 Pro 证书。未通过后，结果视图会推荐需要重温的模块。

**/account/partner/drill** 的每日练习是每天五道题，没有计时。答错不会有任何损失，每个答案都会显示解释，摘要则显示当前和最长的连续天数。

## 证书

**/account/partner/certificates** 页面列出证书，含编号、持有人、方向、日期和状态。**Download PDF** 保存一份，**Copy verification link** 给出任何人都可以打开的链接。续期日期决定仪表板上的警告。

**/account/verify** 的公开页面用于查验证书编号，**/account/verify/:certificateNumber** 则直接打开结果。无需登录。它会显示持有人、方向、计划、状态和日期，或说明未找到该编号。

## 销售赋能

**/account/partner/enablement** 的索引汇集了谈话要点和指南：Rediacc 是什么、电梯演讲、核心能力、首次会面指南、异议处理、竞争定位、方案选择器、产品与服务的区别以及定价说明。每个主题在 **/account/partner/enablement/:slug** 打开。

## 相关内容

- [合作伙伴的客户、商机与报价](/zh/docs/partner-portal-customers)
- [合作伙伴管理](/zh/docs/admin-portal-partners)
- [订阅与许可](/zh/docs/subscription-licensing)
