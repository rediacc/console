---
title: "HIPAA 法規遵循"
description: "Rediacc 的加密與隔離架構如何對應 HIPAA 保護健康資訊的防護要求。"
category: "Legal"
tags:
  - compliance
  - security
subcategory: regulations
order: 3
language: zh-Hant
sourceHash: "25d5c42c279aecac"
---

《健康保險可攜與責任法案》（HIPAA）訂定美國保護「受保護健康資訊」（PHI）的標準，適用於持有這類資訊的受規範實體及其業務夥伴。全文：[Public Law 104-191](https://www.govinfo.gov/content/pkg/PLAW-104publ191/html/PLAW-104publ191.htm)。

Rediacc 提供技術防護措施。HIPAA 法遵另外還需要政策、風險分析、訓練與協議，這些是任何軟體都無法提供的。

## 技術防護措施

| 要求 | 參照 | Rediacc 的功能 |
|-------------|-----------|--------------------|
| 存取控制 | 45 CFR 164.312(a) | SSH 金鑰驗證、綁定 IP 且限定範圍的 API 權杖、儲存庫之間的隔離。 |
| 稽核控制 | 45 CFR 164.312(b) | 稽核紀錄涵蓋身分驗證、API 權杖、設定檔儲存區、授權與機器操作，可依使用者與團隊檢視，並可匯出 JSON。 |
| 完整性 | 45 CFR 164.312(c) | 分叉在變更前保留原始資料的副本。`rdc repo admin validate` 會檢查加密的儲存庫、其檔案系統與設定。 |
| 加密 | 45 CFR 164.312(a)(2)(iv) | 每個儲存庫都以自己的金鑰進行靜態加密。設定檔儲存區在用戶端加密。 |
| 傳輸安全 | 45 CFR 164.312(e) | 遠端操作透過 SSH 執行，備份傳輸的是加密的磁碟區。 |

## 行政與實體防護措施

| 要求 | Rediacc 的功能 |
|-------------|--------------------|
| 人員存取 | 限定範圍的 API 權杖與以團隊為基礎的存取，成員從團隊移除時撤銷其權杖。 |
| 資安事件 | 在涵蓋的操作範圍內，稽核紀錄會記下誰做了什麼。付費方案的流量紀錄（顯示流量大小與目的地，不顯示內容）規劃中，在 Rediacc 代管的帳戶上尚未提供。不會產生 HIPAA 專用報告。 |
| 應變規劃 | 以 `rdc repo push` 與 `rdc repo pull` 進行加密的多目的地備份，並以分叉進行復原。 |
| 設施與裝置安全 | 機器由客戶掌控。未掛載的儲存庫是一個加密磁碟區，沒有認證資訊就無法讀取。 |

## 業務夥伴協議

Rediacc 軟體在客戶的基礎架構上執行。儲存庫資料不會經過 Rediacc 的系統，代管備份（以客戶持有的金鑰加密）以及客戶使用[代管指令服務](/zh-Hant/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)與 AI 聊天時其所讀取的內容除外。Rediacc 本身不提供 BAA。Rediacc AI 不得用於健康資料。通常需要與基礎架構供應商（例如雲端或主機代管業者）簽訂 BAA。

選用的設定檔儲存區透過 Rediacc 的帳戶伺服器同步在用戶端加密的設定檔，該伺服器無法解密。Rediacc 的帳戶服務是否需要 BAA，取決於組織在其中儲存了什麼。請勿在設定項目、儲存庫名稱與標籤中放入 PHI，並向法律顧問確認。

## 開發用副本

含 PHI 的儲存庫，其分叉也含有 PHI。Rediaccfile 的 `up()` 掛鉤可以在分叉後執行組織自己的指令稿，移除 PHI 與權杖。Rediacc 本身不會對資料進行去識別化，因此在開發人員使用副本之前，請先驗證結果。

## 相關內容

- [法規遵循概觀](/zh-Hant/docs/legal-overview)
- [設定檔儲存空間](/zh-Hant/docs/config-storage)
- [安全模型](/zh-Hant/docs/security-model)
