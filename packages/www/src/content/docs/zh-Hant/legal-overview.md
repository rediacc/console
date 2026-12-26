---
title: "法規遵循實際上要求什麼"
description: "Rediacc 的自架架構如何對應主要的法規遵循框架，以及哪些責任仍由客戶承擔。"
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 0
language: zh-Hant
sourceHash: "3ac5b816ec5cb564"
---

Rediacc 在客戶自己的機器上執行。分叉與部署期間，儲存庫資料都留在這些機器上，客戶同時是這些資料的控管者與處理者。就[代管指令服務](/zh-Hant/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)與 AI 聊天在客戶使用時所讀取的內容而言，Rediacc 是處理者。代管備份以加密形式儲存，金鑰由客戶持有。本節各頁面將 Rediacc 的技術能力對應到特定法規，並附上官方條文連結。

這些頁面說明架構如何支援某項要求，任何一頁都不構成法律意見或認證。政策、程序、教育訓練與第三方稽核仍是客戶的工作。

## 框架

| 框架 | 範圍 | 頁面 |
|-----------|-------|------|
| GDPR | 歐盟資料保護 | [GDPR](/zh-Hant/docs/legal-gdpr) |
| SOC 2 | 信任服務準則 | [SOC 2](/zh-Hant/docs/legal-soc2) |
| HIPAA | 美國健康資訊 | [HIPAA](/zh-Hant/docs/legal-hipaa) |
| CCPA | 加州隱私權利 | [CCPA](/zh-Hant/docs/legal-ccpa) |
| ISO 27001 | 資訊安全控制措施 | [ISO 27001](/zh-Hant/docs/legal-iso27001) |
| PCI DSS | 信用卡及簽帳金融卡資料 | [PCI DSS](/zh-Hant/docs/legal-pci-dss) |
| NIS2 與 DORA | 歐盟網路安全與金融韌性 | [NIS2 與 DORA](/zh-Hant/docs/legal-nis2-dora) |
| 資料落地法規 | PIPL、LGPD、KVKK、PIPA 等 | [資料主權](/zh-Hant/docs/legal-data-sovereignty) |

## 共通基礎

每個框架頁面都對應到相同的能力。

- **靜態加密。** 每個儲存庫以自己的金鑰靜態加密。儲存庫的認證資訊保存在客戶的設定檔中。
- **隔離。** 每個儲存庫在自己的 Docker 常駐程式中以自己的網路執行，因此不同儲存庫的容器彼此不通訊。
- **本機分叉。** `rdc repo fork` 在幾秒內於同一台機器上建立副本，不需網路傳輸。
- **加密備份。** `rdc repo push` 與 `rdc repo pull` 透過 SSH 搬移加密磁碟區。請參閱[備份目的地](/zh-Hant/docs/backup-destinations)。
- **稽核紀錄。** 身分驗證、API 權杖、設定檔儲存區操作、授權作業與 CLI 的機器操作都會記錄。組織管理員可在入口網站的「活動」頁面讀取；如需匯出，可向支援團隊申請。
- **選用的設定檔儲存區。** 設定檔在上傳前於用戶端加密，伺服器只持有密文。請參閱[設定檔儲存空間](/zh-Hant/docs/config-storage)。
- **事件證據。** 付費方案另提供事件計時。每個儲存庫的網路流量紀錄規劃中，在 Rediacc 代管的帳戶上尚未提供。請參閱[事件應變](/zh-Hant/docs/incident-response)。

## 未涵蓋的部分

帳戶服務（入口網站、授權作業、稽核紀錄、設定檔儲存區）由 Rediacc 在美國公司 Cloudflare 上營運，並處理成員電子郵件與稽核事件等帳戶資料。所選區域決定這些資料的所在地：請參閱[資料區域](/zh-Hant/docs/data-regions)。

## 接受條款

位於 **/account/terms** 的「服務條款」頁面會記錄成員已接受現行服務條款。新版本生效時會出現此頁面。已經接受過的帳戶會看到已接受的版本與**繼續**按鈕。

- **接受並繼續**會儲存對現行版本的接受紀錄，並返回原本要前往的頁面。
- **檢閱**會從更新通知以及帳戶設定中的「法律資訊」卡片，開啟已公布的服務條款與隱私權政策。該卡片也列出每個已公布版本及成員接受的日期。

## 相關內容

- [架構](/zh-Hant/docs/architecture)
- [儲存庫](/zh-Hant/docs/repositories)
- [帳戶安全與 API](/zh-Hant/docs/account-security)
