---
title: 帳戶管理
description: Rediacc 中的組織、成員、角色與團隊。
category: Guides
tags:
  - account
subcategory: account
order: 12
language: zh-Hant
sourceHash: "150de50f3b9d6cab"
---

# 帳戶管理

註冊帳戶時會自動建立一個組織。組織是最上層的容器，包含機器、儲存庫、訂閱，以及受邀參與工作的人員。每個帳戶只有一個組織，所有團隊與資源都歸屬於該組織。方案、帳務與授權請參閱[訂閱與授權](/zh-Hant/docs/subscription-licensing)。

![Registration Flow](/img/account-registration-flow.svg)

## 組織

每個組織都有不重複的名稱（預設為擁有者的電子郵件地址）、一份訂閱，以及一個所有成員都會自動加入的預設團隊。新帳戶從 Free 方案開始。註冊時選擇的資料區域無法更改，入口網站中的區域標章會顯示該區域。請參閱[資料區域](/zh-Hant/docs/data-regions)。

## 方案限制

每個方案決定一份訂閱包含的授權數量，以及由此而來的各項限制。一份授權最多涵蓋 5 台機器。機器如何計算，請參閱[機器與叢集](/zh-Hant/docs/subscription-licensing-slots)。

| 方案 | 授權 | 機器 | 儲存庫大小（GB） | 每月建置次數 | 使用者 | 儲存庫 | 每台機器的 CPU |
|---|---|---|---|---|---|---|---|
| 免費授權 | 1 | 不限數量 | 3 | 0 | 1 | 1 | 16 |
| Free | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | 1 到 {{limit:PROFESSIONAL.floatingMax}} | 每份授權 5 台 | {{limit:PROFESSIONAL.repoSizeGb}} | 每份授權 {{limit:PROFESSIONAL.issuancesPerMonth}} | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | 1 到 {{limit:BUSINESS.floatingMax}} | 每份授權 5 台 | {{limit:BUSINESS.repoSizeGb}} | 每份授權 {{limit:BUSINESS.issuancesPerMonth}} | 無上限 | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} 以上 | 每份授權 5 台 | {{limit:ENTERPRISE.repoSizeGb}} | 每份授權 {{limit:ENTERPRISE.issuancesPerMonth}} | 無上限 | 無上限 | 無上限 |

Enterprise 的儲存庫大小與每月建置次數是預設值，可由 Enterprise 報價提高。價格請見[定價頁面](/zh-Hant/pricing)。

## 成員與角色

![Role Hierarchy](/img/account-role-hierarchy.svg)

| 角色 | 權限 |
|---|---|
| 擁有者 | 完整控制：帳務、移轉擁有權、所有成員與團隊 |
| 管理員 | 邀請與移除成員、管理團隊、撤銷 API 權杖 |
| 成員 | 檢視組織資料、建立 API 權杖、使用獲指派的團隊 |

只有擁有者能管理帳務：開始使用方案、變更帳單資料、升級或取消。取消後，方案會持續到已付款期間結束，之後帳戶轉為 Free 方案。請參閱[取消與解除契約](/zh-Hant/docs/subscription-licensing#cancelling-and-withdrawing)。

### 邀請成員

1. 在入口網站開啟**組織 > 成員**。
2. 在**邀請成員**下輸入公司電子郵件地址。
3. 選取**傳送邀請**。對方接受之前，邀請會保持待處理狀態。

待處理的邀請會計入方案的使用者上限。移除成員時，其 API 權杖與設定檔儲存空間權杖會立即撤銷。

## 團隊

團隊用來劃分組織內的資源範圍。每個組織一開始都有一個預設團隊。

![Team Structure](/img/account-team-structure.svg)

| 團隊角色 | 權限 |
|---|---|
| 團隊管理員 | 新增與移除團隊成員 |
| 成員 | 使用團隊的資源 |

組織的擁有者與管理員不必是團隊成員，也能存取每個團隊。

## 相關內容

- [帳戶安全與 API](/zh-Hant/docs/account-security)
- [訂閱與授權](/zh-Hant/docs/subscription-licensing)
- [委派憑證](/zh-Hant/docs/license-chain-delegation)
- [入口網站通知與電子郵件通知](/zh-Hant/docs/portal-notifications)
