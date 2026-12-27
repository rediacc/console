---
title: "SOC 2 法規遵循"
description: "Rediacc 的稽核紀錄、變更流程與存取控制如何為 SOC 2 Trust Services Criteria 提供佐證。"
category: "Legal"
tags:
  - compliance
subcategory: frameworks
order: 2
language: zh-Hant
sourceHash: "b4bfa4f041eeec7f"
---

SOC 2 是 AICPA 的一套聲明框架。稽核人員會依五項 Trust Services Criteria 測試組織的控制措施是否有效：安全性、可用性、處理完整性、機密性與隱私權。參考資料：[AICPA SOC 2](https://www.aicpa-cima.com/topic/audit-assurance/audit-and-assurance-greater-than-soc-2)。

Rediacc 未持有自架工具的 SOC 2 報告，也無法讓組織符合法規。它提供技術控制措施與稽核人員可抽樣的佐證。

## 準則對照

| 準則 | Rediacc 功能 |
|----------|--------------------|
| 安全性 (CC6) | 各儲存庫靜態加密、以 SSH 金鑰存取機器、每個儲存庫一個 Docker 常駐程式與網路。認證資訊保存在客戶的設定檔中。 |
| 可用性 (A1) | 以 `rdc repo push` 與 `rdc repo pull` 進行加密備份，並以分叉支援回復。請參閱[備份目的地](/zh-Hant/docs/backup-destinations)。 |
| 處理完整性 (PI1) | Rediaccfile 的 `up` 與 `down` 掛鉤讓部署可重複執行。`rdc repo admin validate` 檢查儲存庫完整性。 |
| 機密性 (C1) | 各儲存庫加密與隔離。設定檔儲存區在用戶端加密，伺服器只持有密文。 |
| 隱私權 (P1-P8) | 儲存庫資料留在客戶的機器上，代管備份（已加密）以及[代管指令服務](/zh-Hant/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)與 AI 聊天所讀取的內容除外。加密認證資訊保存在客戶的設定檔中。 |

## 稽核軌跡

稽核紀錄會記載：

- **身分驗證。** 登入、登出、密碼變更、雙重驗證變更與工作階段撤銷。
- **權限。** API 權杖建立與撤銷、角色變更與團隊成員資格。
- **設定。** 設定檔儲存區推送與拉取、成員管理與存取失敗。
- **軟體授權。** 授權核發與訂閱變更。
- **機器操作。** 儲存庫建立、啟動、停止與刪除、分叉、備份推送與拉取、檔案同步與終端機工作階段。

組織管理員可在入口網站的「活動紀錄」頁面依類型與日期篩選，並匯出 JSON 供自有工具使用。請參閱[帳戶安全](/zh-Hant/docs/account-security)。

## 變更管理

分叉提供一條從正式環境狀態出發、可審查的變更路徑。

1. 用 `rdc repo fork` 分叉正式環境儲存庫。
2. 在分叉上套用並測試變更。
3. 用 `rdc repo promote` 提升分叉。

機器操作會連同時間戳記與執行者身分記錄在稽核紀錄中。核准與審查步驟屬於組織自身的流程，因為紀錄顯示做了什麼，而非是否經過核准。

## 存取控制

- **機器。** SSH 金鑰驗證。
- **API 權杖。** 限定範圍的權限與可選的 IP 綁定。成員離開團隊時，權杖即撤銷。
- **儲存庫。** 取得一個儲存庫的存取權，並不代表能存取同一台機器上的另一個儲存庫。
- **設定檔儲存區。** 權杖輪替與立即撤銷成員。請參閱[設定檔儲存空間](/zh-Hant/docs/config-storage)。

## 組織安全設定
<!-- proof: settings-controls -->

擁有者與管理員在入口網站的「組織安全」頁面，為整個組織設定這些控制措施。該頁面的法遵匯出會列出每項設定的目前值、各安全性等級下的值以及下列準則，讓稽核人員可依此表抽樣比對匯出內容。請參閱[組織安全](/zh-Hant/docs/organization-security)。

| 設定 | 匯出鍵 | SOC 2 準則 |
|---|---|---|
| 要求雙重驗證 | `identity.twoFactorRequired` | CC6.1, CC6.2 |
| 雙重驗證寬限期（天） | `identity.twoFactorGraceDays` | CC6.1 |
| 工作階段閒置逾時（分鐘） | `session.idleMinutes` | CC6.1 |
| 工作階段有效期限（小時） | `session.absoluteHours` | CC6.1 |
| API 權杖最長期限（天） | `token.apiMaxDays` | CC6.1, CC6.2 |
| API 權杖必須設定到期日 | `token.apiExpiryRequired` | CC6.1, CC6.2 |
| 代理程式授權最長期限（天） | `token.agentGrantMaxDays` | CC6.1, CC6.3 |
| 已連接的 AI 不得要求刪除原始應用程式 | `token.agentDeletesForbidden` | CC6.1, CC6.3 |
| 無人值守時段上限（小時） | `console.unattendedMaxHours` | CC6.3, CC8.1 |
| 強制安全性郵件 | `notice.mandatorySecurityMails` | CC7.2 |
| 邀請網域 | `membership.inviteDomains` | CC6.2 |
| 儲存區閒置鎖定上限（分鐘） | `config.maxIdleLockMinutes` | CC6.1 |
| 核准時段上限（分鐘） | `config.approvalWindowMaxMinutes` | CC6.1, CC6.3 |
| 危險允許 | `config.dangerousAllow` | CC6.3, CC8.1 |
| 金鑰變更後重新邀請 | `config.reinviteAfterKeyChange` | CC6.2, CC6.3 |
| 加強驗證最低要求 | `config.stepupMinimum` | CC6.1 |
| 停用的 AI 模式 | `console.aiModesDisabled` | CC6.3, CC8.1 |
| SSH 通行期限（天） | `config.sshPassHorizonDays` | CC6.1, CC6.2 |
| 其他組織接管儲存庫 | `repository.takeover` | CC6.2, CC6.3 |
| 應用程式副本啟動時的最大開放程度 | `exposure.copiesStart` | CC6.1, CC6.6 |
| 出現重大漏洞時自動關閉所有應用程式 | `exposure.autoClose` | CC6.6, CC7.3 |
| 應用程式的最大開放狀態（尚未提供） | `exposure.appState` | CC6.6 |
| 解鎖需要通行密鑰 | `config.requirePasskey` | CC6.1 |
| 獨立的核准金鑰 | `config.requireSeparateApprovalKey` | CC6.1, CC6.3 |
| 團隊隔離 | `config.teamIsolation` | CC6.1, CC6.3 |
| 安全聯絡人 | `notice.securityContact` | CC7.3 |

## 相關內容

- [法規遵循概觀](/zh-Hant/docs/legal-overview)
- [安全模型](/zh-Hant/docs/security-model)
- [儲存庫](/zh-Hant/docs/repositories)
