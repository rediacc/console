---
title: "實體隔離環境的續期與稽核"
description: "在沒有對外存取的情況下續期委派憑證、偵測共用的憑證，並為地端部署伺服器設定電子郵件。"
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.2
language: zh-Hant
sourceHash: "e0bfa479a963d287"
---

# 實體隔離環境的續期與稽核

沒有對外 HTTPS 存取的地端部署環境，以人工傳遞的簽章檔案續期其委派憑證。

## 離線續期憑證

1. 在地端部署管理頁面，選取**下載續期請求**（**Download renewal request**）。該檔案包含本機鏈的位置，並由此安裝環境簽署。
2. 用 USB 或加密電子郵件，將檔案移至可存取入口網站的機器。
3. 在入口網站的 **/account/delegation-certs**，選取**上傳續期請求**（**Upload renewal request**）並選擇檔案。
4. 下載新憑證，再傳回地端部署伺服器。
5. 在地端部署管理頁面上傳。

下列請求會被上游拒絕：已超過 7 天、簽署金鑰與現用憑證的不同，或沒有可續期的現用憑證。因鏈不符而被拒的請求，代表偵測到分叉（見下文）。請求被拒時，目前的憑證維持不變。

檔案傳遞期間，安裝環境仍持續核發授權。上傳新憑證時，若它能銜接到本機帳本中已知的某一點，就會被接受。若憑證超前本機鏈或與之不一致，會以 `chain-ahead` 或 `chain-fork` 拒絕。不需要凍結寫入。

## 分叉偵測
<!-- proof: fork-at-renewal -->

用同一張憑證執行的兩台伺服器，會建立兩條不同的鏈。續期後的憑證指明提出請求之伺服器的鏈位置；本身鏈位置不符的伺服器會以 `chain-ahead` 或 `chain-fork` 拒絕它。當回報的位置與上游自己為該訂閱核發的授權矛盾時，上游會以 `CHAIN_FORK_DETECTED` 拒絕續期。上游看不到地端部署伺服器核發的授權，因此不會發現每一個共用的憑證。

## 依要求稽核
<!-- proof: daily-check -->

兩次續期之間沒有自動稽核。若對某條鏈有疑慮，Rediacc 支援團隊可將客戶提供的鏈位置與自身紀錄比對。結果會是有效，或指出兩者第一個不同的序號。

## 電子郵件傳送方式

地端部署伺服器以兩種傳送方式之一寄送帳戶郵件（登入連結、密碼重設、安全通知），啟動時用 `EMAIL_TRANSPORT` 選擇。

| 傳送方式 | 設定 |
|---|---|
| `ses`（預設） | `AWS_SES_ACCESS_KEY_ID`、`AWS_SES_SECRET_ACCESS_KEY`、`AWS_SES_REGION`、`AWS_SES_FROM` |
| `smtp` | `EMAIL_TRANSPORT=smtp`、`SMTP_HOST`、`SMTP_PORT`、`SMTP_USER`、`SMTP_PASSWORD`、`SMTP_SECURE`、`SMTP_FROM` |

任何 SMTP 伺服器都可使用，例如 Exchange、Postfix、SendGrid 或 Mailgun。各傳送方式使用相同的範本。

## 相關內容

- [委派憑證](/zh-Hant/docs/license-chain-delegation)
- [授權鏈與委派](/zh-Hant/docs/license-chain)
- [地端部署安裝](/zh-Hant/docs/on-premise)
