---
title: "NIS2 與 DORA"
description: "Rediacc 如何因應歐盟 NIS2 網路安全指令與 DORA 數位營運韌性要求。"
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 8
language: zh-Hant
sourceHash: "a0e6498565264559"
---

NIS2 與 DORA 為關鍵部門及歐盟金融部門訂定網路安全與營運韌性要求。Rediacc 提供技術控制措施與事件證據。是否列為關鍵實體、風險評估與申報，仍由組織自行負責。

## NIS2

[指令 (EU) 2022/2555](https://eur-lex.europa.eu/eli/dir/2022/2555/oj) 適用於「關鍵」與「重要」實體。

| 要求 | Rediacc 的功能 |
|-------------|--------------------|
| 風險管理（Art. 21） | 每個儲存庫各自靜態加密並彼此隔離、僅限 SSH 的機器存取、稽核紀錄。 |
| 事件處理（Art. 21(2)(b)） | 付費方案提供每個儲存庫的網路流量紀錄（層級可依儲存庫選擇）與調查時間軸。流量紀錄顯示資料量與目的地，不含內容。 |
| 營運持續（Art. 21(2)(c)） | 以 `rdc repo push` 與 `rdc repo pull` 傳送到加密備份目的地，並用分叉回復。 |
| 供應鏈（Art. 21(2)(d)） | 儲存庫資料留在客戶的機器上，代管備份以及[代管指令服務](/zh-Hant/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)與 AI 聊天所讀取的內容除外。代管備份以加密形式存放於美國公司 Cloudflare。除非客戶自行營運帳戶服務，否則 Rediacc 的帳戶服務仍屬供應商。使用 Rediacc AI 時，Anthropic 是供應鏈中的另一個供應商。 |
| 網路安全（Art. 21(2)(e)） | 每個儲存庫各有一個 Docker 常駐程式與網路。 |
| 加密（Art. 21(2)(h)） | 每個儲存庫以自己的金鑰靜態加密。設定檔儲存區在用戶端加密。 |
| 存取控制（Art. 21(2)(i)） | SSH 金鑰、可綁定 IP 並限定權限範圍的 API 權杖、選用的雙重驗證。 |
| 事件通報（Art. 23） | 宣告事件即啟動 24 小時與 72 小時的計時。最終報告的一個月期限自通報時起算。 |

### 事件通報

宣告事件會記錄知悉的時間點，並由此啟動三個計時：早期預警 24 小時、通報 72 小時，以及通報後一個曆月內提交最終報告。每個階段都會製作成 PDF、JSON 與 STIX 2.1 格式的簽署報告，並附上與 NIS2 指令欄位的對照表。

事件是否重大，以及要向 CSIRT 或主管機關送出什麼內容，仍由客戶判斷並申報。請參閱[事件應變](/zh-Hant/docs/incident-response)與[事件報告](/zh-Hant/docs/incident-reports)。

## DORA

[規章 (EU) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) 適用於銀行、保險業、投資公司與加密資產服務提供者。

| 要求 | Rediacc 的功能 |
|-------------|--------------------|
| ICT 風險管理（Art. 6） | 以加密、隔離、稽核紀錄與備份作為技術控制層。 |
| 保護（Art. 9） | 每個儲存庫各自靜態加密並彼此隔離、僅限 SSH 的存取。 |
| 偵測（Art. 10） | 異常偵測器會針對偏離各儲存庫已學習基準的異常流量發出安全通知。它們不能證明已發生入侵，且僅涵蓋付費方案上啟用流量擷取的儲存庫。稽核紀錄支援按使用者與按團隊檢視。 |
| 應變與復原（Art. 11） | 以分叉進行回復與復原測試，加上多目的地備份。 |
| 第三方 ICT 風險（Art. 28-30） | 儲存庫資料留在機構自己的基礎架構上，代管備份以及代管指令服務與 AI 聊天所讀取的內容除外。代管備份以加密形式存放於美國公司 Cloudflare。使用 Rediacc 帳戶服務可能仍需登記為 ICT 服務。 |
| 韌性測試（Art. 24-27） | 以分叉而非正式環境進行測試。 |

### 以分叉進行測試

1. 用 `rdc repo fork` 分叉正式環境的儲存庫。
2. 對分叉執行測試。
3. 用 `rdc repo delete name:tag` 刪除分叉。

分叉是位於同一台機器上、含有正式環境資料的副本，因此正式環境適用的存取控制與資料清理措施同樣適用於它。

## 相關內容

- [法規遵循概觀](/zh-Hant/docs/legal-overview)
- [備份目的地](/zh-Hant/docs/backup-destinations)
- [資安事件應變](/zh-Hant/docs/security-incident-response)
