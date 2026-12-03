---
title: 合作伙伴管理
description: root 管理员如何管理合作伙伴、申请、商机、报价、证书、考试和评估许可。
category: Guides
tags:
  - account
subcategory: account
order: 16.1
language: zh
sourceHash: "0e63445d25b10fe0"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# 合作伙伴管理

**/account/admin** 下的这些仅限 root 的页面用于运营合作伙伴计划。合作伙伴一侧的说明见[合作伙伴门户](/zh/docs/partner-portal)。

## 合作伙伴与申请

| 页面 | 路径 | 用途 |
|---|---|---|
| 合作伙伴 | `/account/admin/partners` | 活跃合作伙伴名册，含公司、等级和加入日期。可按等级和状态筛选 |
| 合作伙伴详情 | `/account/admin/partners/:id` | **Update tier**、暂停与恢复、批准公开目录列表、覆盖评估限额、合规清单、成员、证书和商机 |
| 申请 | `/account/admin/partner-applications` | 加入请求队列。**Review** 显示详情。**Approve** 创建合作伙伴组织并通过邮件发送登录链接。**Reject** 需要填写申请人可见的理由 |

当 Silver 及以上等级缺少两份有效证书时，实际等级会回落到 Registered。

## 商机与报价

| 页面 | 路径 | 用途 |
|---|---|---|
| 商机 | `/account/admin/partner-deals` | 已报备商机队列。被多个合作伙伴注册的域名会标记为冲突。**Approve** 启动 90 天保护期。**Reject** 需要填写理由。已签发的报价会显示其授权状态，需要时可用 **Grant manually** |
| 报价 | `/account/admin/partner-quotes` | 各合作伙伴已签发的报价，含客户、合同总价值、利润率和有效期。可按合作伙伴以及许可是否已授予筛选 |
| 报价详情 | `/account/admin/partner-quotes/:id` | 方案摘要、合作伙伴收益、关联的商机和客户 |

在报价详情页，款项到账后，**Record payment and grant license** 会把客户的订阅升级到报价中的版本。授权无法撤销，且会取代有效的评估许可。

## 认证

| 页面 | 路径 | 用途 |
|---|---|---|
| 题库 | `/account/admin/question-bank` | 按方向、主题和难度创建和编辑考试题目，含选项、正确答案和解析。**Deactivate** 会让题目不再出现在新考试中，同时保留既有答卷的可查性 |
| 证书 | `/account/admin/certificates` | 各合作伙伴的认证，可按合作伙伴筛选。**Revoke** 立即收回证书 |
| 目录版本 | `/account/admin/catalog-versions` | 已发布的报价构建器目录。**View** 查看某个版本。通过粘贴 JSON 发布新版本，保存前会先校验 |

## 评估监督

**/account/admin/evals** 页面列出合作伙伴签发的评估许可，含合作伙伴、客户、套餐、签发日期和到期日期。可按状态以及七天内到期的许可筛选。**Revoke** 会结束评估、暂停客户的试用订阅，并释放该合作伙伴的一个评估名额。

## 相关内容

- [管理门户](/zh/docs/admin-portal)
- [合作伙伴门户](/zh/docs/partner-portal)
