---
title: "CCPA 法規遵循"
description: "Rediacc 的自架模式如何因應加州消費者隱私法（CCPA）對消費者資料保護的要求。"
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 4
language: zh-Hant
sourceHash: "813b8c341844a949"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

加州消費者隱私法（California Consumer Privacy Act，CCPA）是一項州法，賦予加州消費者對其個人資訊的權利，包括知悉蒐集了哪些資料的權利、刪除資料的權利，以及拒絕其資料遭出售的權利。

參考資料：[California Attorney General, CCPA](https://oag.ca.gov/privacy/ccpa)

## 消費者權利對照

CCPA 著重於與個人資訊相關的消費者權利。Rediacc 是部署在您自有基礎架構上的自架工具，不是蒐集或出售消費者資料的第三方服務。下表將 CCPA 權利對應到 Rediacc 如何支援您組織的法規遵循。

| CCPA 權利 | 要求 | Rediacc 的功能 |
|-----------|-------------|-------------------|
| 知情權（1798.100） | 揭露所蒐集資料的類別與目的 | 稽核紀錄追蹤所有資料操作。自架：您的組織可完整掌握每個儲存庫中有哪些資料。 |
| 刪除權（1798.105） | 應要求刪除消費者的個人資訊 | `rdc repo delete` 會停止應用程式，並在至少 7 天後移除其加密的磁碟區。若要不經這段等待就抹除，由人在終端機加上 `--now`。已刪除的分叉會立即移除。[刪除](/zh-Hant/docs/legal-gdpr#erasure)一節列出了在處理之前會一直保留的副本。 |
| 選擇退出權（1798.120） | 不得出售或分享個人資訊 | 儲存庫資料留在客戶的伺服器上。Rediacc 僅以下列形式收到資料：客戶使用 Rediacc 的代管備份儲存空間時的加密備份，以及客戶使用代管指令服務與 AI 聊天時其所讀取的內容。Rediacc 不出售個人資訊。設定檔儲存區在用戶端加密，因此其伺服器無法讀取內容。 |
| 資料安全（1798.150） | 實施合理的安全措施 | 每個儲存庫各自的 AES-256 靜態加密、網路隔離、僅限 SSH 存取、隔離的 Docker 常駐程式、稽核紀錄。設定檔儲存區在用戶端加密。 |

## 服務提供者身分

Rediacc 無法存取客戶儲存庫中的消費者資料，客戶使用[代管指令服務](/zh-Hant/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)與 AI 聊天時其所讀取的內容除外。Rediacc 由客戶的 IT 團隊在客戶自有的基礎架構上營運。Rediacc 公司確實會收到帳戶資料、授權資料與遙測資料（如[隱私權政策](/zh-Hant/privacy-policy)所述），若客戶使用代管儲存空間，還會收到加密的設定檔與備份。這表示：

- 若不使用代管指令服務與 AI 聊天，Rediacc 不處理客戶機器上的儲存庫資料
- 對於代管服務（例如設定檔與備份儲存、代管指令服務與 AI 聊天），適用[資料處理協議](/zh-Hant/data-processing-agreement)
- 您的 CCPA 義務存在於您的組織與您的消費者之間

## 資料清冊

每個 Rediacc 儲存庫都是一個獨立、加密、具有唯一 GUID 的資料單位。您可以精確清查哪些資料存在於何處：

- `rdc machine status <machine> --repositories` 列出機器上的所有儲存庫，包含大小與掛載狀態
- 每個儲存庫在檔案系統、網路與容器層級皆彼此隔離
- 系統會追蹤分叉關係，因此您可以辨識一份資料集的所有副本

CCPA 要求進行資料盤點對應。Rediacc 的儲存庫模型提供了這一點：每份資料集一個 GUID，可按機器逐一列舉，並追蹤分叉沿革。
