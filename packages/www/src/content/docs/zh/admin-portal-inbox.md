---
title: 联系、反馈与新闻通讯管理
description: root 管理员如何查看联系留言、CLI 反馈报告、新闻通讯订阅者和引流资料下载。
category: Guides
tags:
  - account
subcategory: account
order: 16.2
language: zh
sourceHash: "620f3d489658f3e2"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# 联系、反馈与新闻通讯管理

**/account/admin** 下的这些仅限 root 的页面，汇集了访客和用户发来的内容。

## 联系

| 页面 | 路径 | 用途 |
|---|---|---|
| 概览 | `/account/admin/contact` | 联系表单提交数量统计：总数、最近七天以及按主题划分 |
| 提交记录 | `/account/admin/contact/submissions` | 每条留言附带姓名、主题、来源和语言。可按状态（新建、已读、已回复、已归档）和主题筛选。可设置状态或删除留言 |

## 反馈

反馈来自 `rdc feedback` 命令。

| 页面 | 路径 | 用途 |
|---|---|---|
| 概览 | `/account/admin/feedback` | 不同指纹的数量和总出现次数，并链接到报告 |
| 报告 | `/account/admin/feedback/reports` | 按指纹分组的报告，包含命令、错误、出现次数、报告人、组织、版本以及首次和最近一次出现时间。可在此更改分组的状态。已修复的分组会记录修复它的版本 |

## 新闻通讯

| 页面 | 路径 | 用途 |
|---|---|---|
| 增长 | `/account/admin/newsletter` | 按来源统计的订阅者、转化率以及引流资料下载量 |
| 订阅者 | `/account/admin/newsletter/subscribers` | 订阅者及其来源、语言和状态（待确认、已确认或已退订）。可按状态或来源筛选，也可删除订阅者 |
| 引流资料 | `/account/admin/newsletter/lead-magnets` | 需登录才能获取的网站资源的下载记录，包含资料名称和日期 |

## 相关内容

- [管理门户](/zh/docs/admin-portal)
- [合作伙伴管理](/zh/docs/admin-portal-partners)
