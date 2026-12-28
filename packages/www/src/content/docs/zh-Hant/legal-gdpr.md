---
title: "GDPR 法規遵循"
description: "Rediacc 的自架架構如何對應 GDPR 在資料保護與隱私方面的要求。"
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 1
language: zh-Hant
sourceHash: "85ffe488263b846f"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

《一般資料保護規則》（GDPR）規範歐盟境內個人的個人資料如何蒐集、處理與儲存。全文：[Regulation (EU) 2016/679](https://gdpr-info.eu/)。

Rediacc 是自架軟體，因此儲存庫資料留在客戶的機器上，內容由客戶決定。本頁將相關條文對應到產品行為。法律責任仍由控管者承擔。

## 條文對照

| 條文 | 要求 | Rediacc 的功能 |
|---------|-------------|--------------------|
| [Art. 5](https://gdpr-info.eu/art-5-gdpr/)，原則 | 資料最小化、完整性、機密性 | 分叉在同一台機器上建立，不經網路傳輸。每個儲存庫都以自己的金鑰進行靜態加密。 |
| [Art. 17](https://gdpr-info.eu/art-17-gdpr/)，刪除 | 依要求刪除個人資料 | `rdc repo delete` 會停止應用程式，其機器在至少 7 天後移除磁碟；由人加上 `--now` 時則立即移除。請參閱下方的「刪除」。 |
| [Art. 25](https://gdpr-info.eu/art-25-gdpr/)，從設計著手的資料保護 | 預設即保護隱私 | 加密一律開啟。儲存庫彼此隔離。設定檔儲存區在用戶端加密。 |
| [Art. 28](https://gdpr-info.eu/art-28-gdpr/)，處理者 | 第三方處理 | 分叉與副本留在客戶的機器上。備份送往客戶選擇的目的地；Rediacc 代管的儲存區在美國公司 Cloudflare 執行，收到的是加密後的備份。就代管指令服務與 AI 聊天所讀取的內容而言，Rediacc 是處理者。 |
| [Art. 30](https://gdpr-info.eu/art-30-gdpr/)，紀錄 | 處理活動紀錄 | 稽核紀錄涵蓋身分驗證、API 權杖、設定檔儲存區操作、授權與機器操作，並可從入口網站的「活動紀錄」頁面匯出 JSON。 |
| [Art. 32](https://gdpr-info.eu/art-32-gdpr/)，安全 | 適當的技術措施 | 靜態加密、依儲存庫隔離、僅限 SSH 的機器存取、限定範圍的 API 權杖，以及選用的雙重驗證。 |
| [Art. 33](https://gdpr-info.eu/art-33-gdpr/)，外洩通報 | 72 小時內通報 | 事件計時器自知悉時起計算 72 小時，分階段報告的欄位對應到 Art. 33(3)。 |

## 刪除

一項請求通常只涉及一個人。請在應用程式內刪除此人的紀錄。先前製作的副本仍包含這些紀錄：分叉、備份，以及下方列出的磁碟。

`rdc repo delete` 會停止應用程式，其機器會將加密的磁碟區保留至少 7 天，讓誤刪可以復原。若要不經這段等待就抹除應用程式，由人在終端機執行 `rdc repo delete <repo>@<machine> --now`。對於已經刪除的應用程式，同一個指令會結束其等待期。分叉的磁碟區會立即移除。

若不另外處理，以下項目在磁碟區移除後仍會存在：

- **雲端備份**會在刪除一段時間後到期，前提是該刪除經過人核准。未經這項核准的刪除（例如由指令稿或 AI 刪除）之後，雲端備份會一直保留，直到由人使用 `rdc backup purge` 將其刪除為止。由人加上 `--now --purge-backups` 可讓它們更早刪除：刪除在帳戶的[延遲刪除期間](/zh-Hant/docs/backup-restore-retention#delayed-destruction)結束時開始，預設為 7 天後。延遲刪除期間為 0 時，刪除立即開始。
- **設定項目。** 已刪除的應用程式或分叉的設定項目會連同可開啟其備份的磁碟金鑰一起保留，直到被清除為止，例如使用 `rdc repo admin archive purge <name>`。使用 `--now` 之後，該指令也會說明如何一併抹除金鑰。
- **遷移後的舊磁碟。** `rdc repo migrate` 會將舊磁碟在舊機器上保留至少 7 天，使用 `--keep-source` 時則保留到有人將它刪除為止。`rdc repo deleted list` 會列出每一個保留中的磁碟，以及其最早的移除時間。
- **移到一旁保留的副本。** 被推送或拉取[移到一旁保留](/zh-Hant/docs/backup-restore-machine-copy#when-the-copy-at-the-destination-may-be-newer)的副本會一直保留，直到有人將它刪除。

其他機器上的副本、其他目的地的備份以及匯出的資料，仍須由客戶自行移除。

## 外洩通報

在付費方案中，事件應變功能會在宣告事件時啟動 24 小時與 72 小時的計時器。最終報告的一個月期限自通報時起算。所選儲存庫的網路流量紀錄規劃中，在 Rediacc 代管的帳戶上尚未提供。流量紀錄顯示流量大小與目的地，不顯示內容。某次外洩是否需要通報，以及申報哪些內容，仍由控管者判斷。請參閱[事件報告](/zh-Hant/docs/incident-reports)。

## 非正式環境的副本

正式環境的分叉帶有正式環境的資料。Rediaccfile 的 `up()` 掛鉤可以在分叉後執行清理指令稿，例如從資料庫移除個人資料、從工作階段移除權杖，讓開發用副本保留結構而不含身分資訊。Rediacc 不會自動執行這類指令稿；它們由客戶自行提供。

## 控管者與處理者

就儲存庫資料而言，客戶既是控管者也是處理者。就[代管指令服務](/zh-Hant/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)與 AI 聊天從儲存庫讀取的內容而言，Rediacc 是處理者。如果組織已接受關於 Rediacc AI 的文字，Anthropic Ireland, Limited 作為 Rediacc 的次處理者回答對話，Cloudflare, Inc. 負責轉送。Rediacc 營運帳戶服務，該服務處理成員電子郵件、授權紀錄與稽核事件等帳戶資料，並保存以客戶持有之金鑰加密的設定檔與代管備份。除非客戶在自己的伺服器上執行，否則該服務在美國公司 Cloudflare 執行。區域選定後就無法變更：請參閱[資料區域](/zh-Hant/docs/data-regions)。

## 相關內容

- [法規遵循概觀](/zh-Hant/docs/legal-overview)
- [資料主權](/zh-Hant/docs/legal-data-sovereignty)
- [設定檔儲存空間](/zh-Hant/docs/config-storage)
