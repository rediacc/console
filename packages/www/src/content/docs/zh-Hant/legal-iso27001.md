---
title: "ISO 27001 法規遵循"
description: "Rediacc 如何對應 ISO 27001 附錄 A 中關於資產管理、密碼技術、備份、紀錄與網路安全的控制措施。"
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 5
language: zh-Hant
sourceHash: "086627cc925428f5"
---

ISO/IEC 27001:2022 是資訊安全管理系統（ISMS）的國際標準。參考資料：[ISO/IEC 27001:2022](https://www.iso.org/standard/27001)。

Rediacc 是 ISMS 技術控制措施中的一個組成部分。它並未涵蓋所有控制措施，也不會為組織提供認證。下表對應它所支援的控制措施。

## 附錄 A 對照

2022 年版將附錄 A 分為組織、人員、實體與技術控制措施。下方標籤為控制主題名稱。

| 控制主題 | Rediacc 功能 |
|---------------|--------------------|
| 資產清冊 | 每個儲存庫有唯一的 GUID。`rdc machine status <machine> --repositories` 列出機器上的儲存庫。 |
| 密碼技術 | 每個儲存庫以自己的金鑰進行靜態加密。遠端操作透過 SSH 執行。設定檔儲存區在用戶端加密。 |
| 存取控制 | SSH 金鑰、可綁定 IP 並限定團隊範圍的 API 權杖、選用的雙重驗證。 |
| 備份 | 用 `rdc repo push` 傳送到加密的目的地，用 `rdc repo pull` 取回。`rdc repo admin validate` 檢查完整性。請參閱[備份目的地](/zh-Hant/docs/backup-destinations)。 |
| 紀錄與監控 | 稽核紀錄記載身分驗證、API 權杖、設定檔儲存區、授權與機器操作。`rdc machine status` 顯示機器健康狀態。 |
| 網路安全 | 每個儲存庫有一個 Docker 常駐程式與網路，因此儲存庫之間不會互相通訊。 |
| 安全開發 | 分叉提供與正式環境一致的測試環境。除非經過資料淨化，分叉仍持有正式環境資料。 |

## 資產管理

每個儲存庫都是一項獨立資產：

- 建立時會指派 GUID。
- `rdc machine status <machine> --repositories` 顯示各機器上的儲存庫。
- 分叉關係記錄複製出的環境來自何處。

## 變更管理

分叉工作流程適合變更流程：

1. **分叉。** `rdc repo fork` 複製正式環境儲存庫。
2. **測試。** 在分叉上套用並驗證變更。
3. **提升。** `rdc repo promote` 將分叉切換為正式環境。
4. **稽核。** 稽核紀錄記載每項操作、時間戳記與執行操作的身分。

稽核紀錄顯示做了什麼，而不是變更是否已獲核准。核准仍屬於組織自己的流程。

## 監控

- 匯出的稽核紀錄可用於定期安全審查。
- `rdc machine status <machine> --system` 顯示機器健康狀態。
- `rdc repo admin validate` 在非預期關機或備份之後驗證儲存庫完整性。

## 組織安全設定
<!-- proof: settings-controls -->

擁有者與管理員在入口網站的**組織安全**頁面為整個組織設定這些控制措施。該頁面的**法遵匯出**會列出每項設定的目前值、在各安全性等級下的值，以及下表的附錄 A 控制措施，稽核人員可據此對照抽查匯出內容。請參閱[組織安全](/zh-Hant/docs/organization-security)。

| 設定 | 匯出鍵 | 附錄 A 控制措施 |
|---|---|---|
| 要求雙重驗證 | `identity.twoFactorRequired` | A.5.17, A.8.5 |
| 雙重驗證寬限期（天） | `identity.twoFactorGraceDays` | A.8.5 |
| 工作階段閒置逾時（分鐘） | `session.idleMinutes` | A.8.5 |
| 工作階段有效期限（小時） | `session.absoluteHours` | A.8.5 |
| API 權杖最長期限（天） | `token.apiMaxDays` | A.5.17, A.8.5 |
| API 權杖必須設定到期日 | `token.apiExpiryRequired` | A.5.18 |
| 代理程式授權最長期限（天） | `token.agentGrantMaxDays` | A.5.18, A.8.2 |
| 已連接的 AI 不得要求刪除原始應用程式 | `token.agentDeletesForbidden` | A.5.18, A.8.2 |
| 無人值守時段上限（小時） | `console.unattendedMaxHours` | A.8.2 |
| 強制安全性郵件 | `notice.mandatorySecurityMails` | A.8.15 |
| 邀請網域 | `membership.inviteDomains` | A.5.16 |
| 儲存區閒置鎖定上限（分鐘） | `config.maxIdleLockMinutes` | A.8.5 |
| 核准時段上限（分鐘） | `config.approvalWindowMaxMinutes` | A.8.2, A.8.5 |
| 危險允許 | `config.dangerousAllow` | A.8.2 |
| 金鑰變更後重新邀請 | `config.reinviteAfterKeyChange` | A.5.18 |
| 加強驗證最低要求 | `config.stepupMinimum` | A.5.17, A.8.5 |
| 停用的 AI 模式 | `console.aiModesDisabled` | A.8.2 |
| SSH 通行期限（天） | `config.sshPassHorizonDays` | A.5.18, A.8.5 |
| 其他組織接管儲存庫 | `repository.takeover` | A.5.15, A.5.18 |
| 應用程式副本啟動時的最大開放程度 | `exposure.copiesStart` | A.5.15 |
| 出現重大漏洞時自動關閉所有應用程式 | `exposure.autoClose` | A.8.16 |
| 應用程式的最大開放狀態（尚未提供） | `exposure.appState` | A.5.15 |
| 解鎖需要通行密鑰 | `config.requirePasskey` | A.8.5 |
| 獨立的核准金鑰 | `config.requireSeparateApprovalKey` | A.8.2 |
| 團隊隔離 | `config.teamIsolation` | A.5.15 |
| 安全聯絡人 | `notice.securityContact` | A.5.24 |

## 相關內容

- [法規遵循概觀](/zh-Hant/docs/legal-overview)
- [架構](/zh-Hant/docs/architecture)
- [儲存庫](/zh-Hant/docs/repositories)
