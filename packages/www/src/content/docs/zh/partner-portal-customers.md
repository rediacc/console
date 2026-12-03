---
title: 合作伙伴的客户、商机与报价
description: 合作伙伴如何管理客户和评估许可、登记商机并构建客户报价。
category: Guides
tags:
  - account
subcategory: account
order: 15.1
language: zh
sourceHash: "6a8cec7bd6e668fa"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# 合作伙伴的客户、商机与报价

**/account/partner** 下的这些页面涵盖合作伙伴的商务工作：客户、评估、已登记的商机和报价。

## 客户

**/account/partner/customers** 页面列出合作伙伴管理的组织，可按公司或联系人搜索。

1. 选择 **Add customer**，输入公司、联系人姓名，以及可选的联系人邮箱。
2. 添加时不会发送任何邮件。联系人会在首个报价签发时收到登录链接。
3. 缺少的联系人邮箱可以在列表中补充一次。

一个客户只属于一个合作伙伴。

## 评估许可

**/account/partner/customers/:id** 的客户页面显示联系详情和评估许可。

- **Send login link** 会通过邮件向客户发送登录链接。
- **Issue eval license** 会创建一个评估许可，天数自选，有最大值。每个客户有一个有效许可，合作伙伴同时有效的许可数量也有上限。
- 每个许可都可以下载、再次通过邮件发送或吊销。吊销会结束客户的访问。

客户在[订阅与许可](/zh/docs/subscription-licensing)中介绍的“试用”标签页里查看评估。

## 商机

登记商机会在商机获得批准后的 90 天内，保护合作伙伴在该商机上的利润。

1. 打开 **/account/partner/deals/new**。
2. 选择已有客户，或输入新客户（公司和域名）。
3. 输入金额和币种、距今足够远的预计成交日期，以及说明。续约不能登记为新商机。
4. 提交审批。

**/account/partner/deals** 的列表显示编号、客户、金额、状态和保护期，可按状态筛选。**/account/partner/deals/:id** 的商机页面显示说明、状态时间线、保护期和关联的报价。当商机已获批准且在保护期内时，已登记商机的折扣适用于关联的报价。**Mark won** 和 **Mark lost** 只在保护期内可用。

## 报价

**/account/partner/offers** 页面列出客户方案，含报价编号、状态和最后更新时间。**New offer** 需要一个名称和一个客户。某一行可以打开、复制、签发后归档，或在草稿状态下删除。

**/account/partner/offers/:id** 的构建器包含以下部分：设置、容量、功能、培训、支持、迁移、恢复、安全、解锁和折扣，`/account/partner/offers/:id/:section` 会打开其中一个。编辑会自动保存，已登记的商机在折扣部分关联。**Issue quote** 会冻结一份快照，分配报价编号，并使报价变为只读。

**/account/partner/offers/:id/proposal** 的方案是面向客户的视图。**Download PDF** 会生成用于发送的文档。

## 相关内容

- [合作伙伴门户](/zh/docs/partner-portal)
- [合作伙伴管理](/zh/docs/admin-portal-partners)
