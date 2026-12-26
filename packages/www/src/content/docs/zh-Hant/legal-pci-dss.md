---
title: "PCI DSS 法規遵循"
description: "Rediacc 的加密、各儲存庫隔離與稽核紀錄如何對應 PCI DSS 要求。"
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 6
language: zh-Hant
sourceHash: "9b62d022863d0938"
---

PCI DSS v4.0.1 適用於任何儲存、處理或傳輸持卡人資料的組織。參考：[PCI Security Standards Council](https://www.pcisecuritystandards.org/document_library/)。

Rediacc 是基礎架構工具，並非經 PCI 認證的服務。其儲存庫隔離與加密可以減少存有持卡人資料的系統。範圍界定、證據與評鑑仍由組織與其評鑑人員負責。

## 要求對應

| 要求 | Rediacc 的功能 |
|-------------|--------------------|
| Req 1，網路安全控制 | 每個儲存庫在自己的 Docker 常駐程式與網路中執行，不同儲存庫的容器彼此不通訊。 |
| Req 2，安全組態 | Rediaccfile 生命週期掛鉤讓組態可重現。加密認證資訊是隨機產生的。 |
| Req 3，保護儲存的帳戶資料 | 每個儲存庫都以自己的金鑰進行靜態加密。 |
| Req 4，保護傳輸中的資料 | 遠端操作透過 SSH 執行，備份傳輸的是加密磁碟區。 |
| Req 6，安全開發 | 分叉提供不連接正式環境的測試環境。分叉仍含有正式環境的資料，因此請先清除敏感內容，或將它視為評估範圍的一部分。 |
| Req 7，限制存取 | 能存取一個儲存庫並不代表能存取另一個。使用 SSH 金鑰驗證。 |
| Req 8，識別與驗證 | SSH 金鑰、可綁定 IP 的限定範圍 API 權杖、選用的雙重驗證。 |
| Req 9，實體存取 | 機器由客戶控管。沒有認證資訊就無法讀取加密磁碟區。 |
| Req 10，記錄與監控 | 稽核紀錄記錄身分驗證、API 權杖、設定檔儲存區、授權與機器操作，可依使用者、團隊、類型與日期篩選，並可匯出 JSON。 |
| Req 12.8，第三方供應商 | Rediacc 不處理儲存庫資料，代管備份（以加密形式儲存）以及組織使用[代管指令服務](/zh-Hant/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)與 AI 聊天時其所讀取的內容除外。 |

## 網路分段

每個儲存庫預設即相互隔離，不需要維護一套防火牆規則。支付處理儲存庫有自己的 Docker 常駐程式與網路，與同一台機器上的其他應用程式分開。

這種分段是否滿足某個持卡人資料環境的 Req 1，由評鑑人員決定。主機層級的控制、機器本身的防火牆以及對機器的存取，不在儲存庫邊界之內。

## 範圍

自架可透過下列方式縮小範圍：

- 透過 Rediacc 的持卡人資料流中沒有任何雲端供應商。
- 加密認證資訊保存在客戶的設定檔中。
- 實體安全由客戶管理。

Rediacc 的帳戶服務處理帳戶與授權資料，不處理儲存庫內容。請勿在設定檔儲存區的項目、儲存庫名稱與標籤中放入持卡人資料。

## 相關內容

- [法規遵循概觀](/zh-Hant/docs/legal-overview)
- [架構](/zh-Hant/docs/architecture)
- [帳戶安全與 API](/zh-Hant/docs/account-security)
