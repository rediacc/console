---
title: "DORA 供應商資訊表"
description: "金融實體抄錄至其 DORA 資訊登錄冊的供應商資料：法律身分、服務、資料所在地、分包商、通知期間與準據法。"
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 9
language: zh-Hant
sourceHash: "2e99d5a345f79c07"
---

本表列出適用[歐盟規章 (EU) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) 的金融實體，通常會抄錄至其 ICT 第三方服務供應商資訊登錄冊的內容（施行規章 (EU) 2024/2956，範本 B_02.02、B_05.01 與 B_05.02）。內容說明 Rediacc 目前提供的項目。已規劃但尚未推出的項目，會標示為規劃中。服務分類、關鍵性評估與登錄冊本身仍由金融實體負責。法規對照請參閱 [NIS2 與 DORA](/zh-Hant/docs/legal-nis2-dora)。

## 供應商身分

<!-- proof: provider-entity -->

| 欄位 | 內容 |
|---|---|
| 法定名稱 | {{legalName}} |
| 註冊國家 | 愛沙尼亞 |
| 登記機關 | {{registerName}} |
| 登記代碼 | {{registryCode}} |
| EUID | 須依愛沙尼亞商業登記摘錄確認；可依要求提供 |
| VAT 號碼 | {{vatNumber}} |
| 登記地址 | {{addressLine1}}, {{addressLine2}}, Tallinn, Harju maakond, 10115, 愛沙尼亞 |
| LEI | 未持有 |

## 服務與資料所在地

<!-- proof: region-hosts -->

### 服務與登錄類型

| 服務 | 內容 | 登錄服務類型 |
|---|---|---|
| 代管帳戶服務 | 位於 `<region>.rediacc.cloud` 的帳戶入口網站與 API：登入、組織、訂閱、授權核發、加密設定儲存、代管備份儲存、事件紀錄、代管指令服務與 AI 助理。 | S19，代管服務 |
| 地端部署軟體 | `rdc` CLI 與伺服器上的 Rediacc 代理程式，由金融實體在自己的機器上執行。儲存庫資料留在這些機器上。 | S13（軟體授權）；購買支援時另加 S03（ICT 專案管理與支援） |

哪些列適用，取決於金融實體使用哪些項目。登錄類型僅為建議對照。最終選擇由金融實體依其登錄規則決定。

### 地端部署選項

儲存庫、其 Docker 常駐程式與資料在金融實體營運的機器上執行，`rdc` 透過 SSH 連接。僅當金融實體使用[代管指令服務](/zh-Hant/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)或 AI 助理時，Rediacc 才處理執行中的儲存庫資料。使用代管備份時，Rediacc 以加密形式儲存，金鑰由客戶持有。授權、設定與備份功能是否使用代管帳戶服務，仍可自行選擇。請參閱[架構](/zh-Hant/docs/architecture)與[資料主權](/zh-Hant/docs/legal-data-sovereignty)。

### 資料所在地

每個帳戶位於一個區域並固定在該區域。區域在註冊時選定，之後無法變更。

| 區域 | 網域 | 位置 | 存放保證 |
|---|---|---|---|
| 歐洲 | `eu.rediacc.cloud` | 歐盟 | 設定、代管備份與稽核檔案儲存於歐盟管轄範圍內，由 Cloudflare 強制執行。資料庫存放位置僅為位置提示。 |
| 美國 | `us.rediacc.cloud` | 北美東部 | 位置提示，盡力而為 |
| 亞太 | `asia.rediacc.cloud` | 亞太地區 | 位置提示，盡力而為 |

上述位置是 Cloudflare 的區域，並非指名的資料中心。亞太區域的交易郵件從歐盟端點寄出。詳情請參閱[資料區域](/zh-Hant/docs/data-regions)。

## 分包商與通知期間

<!-- proof: dpa-subprocessors -->

### 分包商

此清單與[資料處理協議](/zh-Hant/data-processing-agreement)第 7 節一致。所有項目均為 Rediacc 的直接分包商（鏈中第 1 層）。資料處理協議未列出更深層級。

| 分包商 | 國家 | 層級 | 功能 |
|---|---|---|---|
| Cloudflare, Inc. | 美國；全球網路 | 1 | 代管帳戶入口網站與 API（Workers）、帳戶資料庫（D1）、由 Rediacc 代管的備份儲存空間與物件儲存（R2）、內容傳遞、DNS、表單機器人防護（Turnstile）、代管指令服務與 AI 助理的容器，以及活動報告的儲存（Analytics Engine）。僅在客戶已接受關於 Rediacc AI 的文字時：將聊天內容轉送至 Anthropic（AI Gateway），以及這些呼叫的紀錄（不含問題與回答） |
| Amazon Web Services, Inc.（Amazon Simple Email Service） | 服務帳戶區域的 AWS 區域 | 1 | 寄送交易郵件，例如登入連結、通知與發票 |
| Hostinger | 歐盟（虛擬伺服器） | 1 | 接收遙測資料與服務紀錄的遙測與可觀測性端點 |
| Anthropic Ireland, Limited | 愛爾蘭；在美國、歐洲、亞洲及澳洲處理，在美國儲存；為安全檢查、支援及資安事件，亦在 Anthropic 或其集團營運的其他國家／地區處理 | 1 | 僅在客戶已接受關於 Rediacc AI 的文字時：以 AI 模型回答對話 |

客戶連接到 AI 助理或自己的 AI 代理程式的模型供應商不屬於分包商，因為是由客戶選擇並與其訂有契約。Rediacc AI 的供應商屬於分包商，因為是由 Rediacc 選擇並與其訂有契約。

### 通知期間

| 事件 | 期間 |
|---|---|
| 新增或更換分包商 | 變更前至少 30 天，以更新資料處理協議並通知帳戶電子郵件的方式進行。於該期間內提出合理異議，可能導致受影響的服務終止，並退還預付費用。就 Rediacc AI，擁有者或管理員接受關於它的文字，即授權該文字中列名的兩家公司，它們自該時起即可運作。 |
| 服務條款的重大變更 | 生效前至少 30 天 |
| 價格變更 | 於適用的計費週期前至少 30 天（按月）或 60 天（按年） |
| 終止前補正重大違約 | 以文字形式通知後 30 天 |
| 終止後匯出帳戶資料 | 30 天內，之後自運作中的系統刪除 |
| Rediacc 的資安事件 | 24 小時內發出早期預警、72 小時內通報，兩者皆自 Rediacc 知悉起算，並於通報後一個月內提出最終報告。請參閱[資安事件應變](/zh-Hant/docs/security-incident-response)。 |

對採用 DORA 設定（profile）的組織，於 Rediacc 知悉後 4 小時內盡力發出首次通知的功能，仍在規劃中、尚未推出。在指定代理人與第二條呼叫路徑到位之前，它僅為盡力而為，不是保證。推出之前，24 小時早期預警適用於每個組織。

## 準據法

<!-- proof: terms-governing-law -->

服務條款以愛沙尼亞共和國法律為準據法。除條款中的爭議處理規定另有規定外，位於塔林的 Harju 縣法院（Harju Maakohus）具有專屬管轄權。仲裁條款僅適用於主要營業地位於美國的客戶。

## 事件通知與聯絡方式

<!-- proof: stage-deadlines -->

### 事件聯絡窗口

| 用途 | 聯絡方式 |
|---|---|
| 資安事件與漏洞通報 | [security@rediacc.com](mailto:security@rediacc.com) |
| 契約、資料保護與分包商問題 | [contact@rediacc.com](mailto:contact@rediacc.com) |

Rediacc 的事件通知會透過入口網站與電子郵件，送達受影響組織的擁有者、管理員與安全聯絡人。各組織另設 DORA 聯絡地址的功能，仍在規劃中、尚未推出。

### 規劃中、尚未推出

- 對採用 DORA 設定（profile）的組織，於知悉後 4 小時內盡力發出首次通知。
- 各組織可設定 DORA 聯絡地址作為事件通知收件人。
- 依歐盟執委會範本產生 DORA 事件報告草稿，供金融實體自行通報使用。
- 每份事件通知上印出 Rediacc 的識別資訊區塊（法定名稱、登記代碼、EUID，以及持有時的 LEI）。

### 仍由金融實體負責的事項

- 資訊登錄冊及其關鍵性評估。
- 事件分類，以及決定向主管機關申報哪些內容。
- 本表以外的契約條款、測試計畫與管理機關資訊。
