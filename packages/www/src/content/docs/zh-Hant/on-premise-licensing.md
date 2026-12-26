---
title: "地端部署授權"
description: "地端伺服器如何以委派憑證取得授權，以及如何套用、續期與排解問題。"
category: "Guides"
tags:
  - account
  - security
subcategory: setup
order: 5.1
language: zh-Hant
sourceHash: "1b2e28f4417b433d"
---

# 地端部署授權

地端伺服器依據上游簽署的委派憑證在本機簽發授權。憑證授權該伺服器自己的簽署金鑰，並將其限制在訂閱的方案限制之內。密碼學設計請參閱[授權鏈與委派](/zh-Hant/docs/license-chain)。本頁說明操作方式。

## 一個訂閱，一套安裝

一個訂閱最多持有一張有效的委派憑證。每套安裝依自己的本機帳本強制執行限制，因此第二張憑證會使配額倍增，且無從核對。預備環境、災難復原或其他區域等獨立環境，各需一個訂閱。建立第二張有效憑證會遭拒絕，系統會指出現有憑證，並提供兩個選擇：續期（保留授權鏈），或撤銷後重新建立（重設授權鏈）。

## 憑證如何送達

安裝程式在機器上產生簽署金鑰，已登入的帳戶為該金鑰簽發憑證。安裝需要能簽發委派憑證的登入身分。若登入身分較舊或成員沒有此權限範圍，系統會要求以啟用雙重驗證（2FA）的擁有者或管理員身分重新執行 `rdc auth login`。也可以在入口網站的**憑證**中建立憑證。無法連到帳戶伺服器的機器，請參閱[地端部署的離線安裝與 CLI](/zh-Hant/docs/on-premise-offline)。

## 更換或續期憑證

```bash
rdc server cert apply accounts.example.com                       # from the logged-in account
rdc server cert apply accounts.example.com --cert cert.json      # from a file
rdc server status accounts.example.com                           # confirm the new certificate id
```

此指令將憑證交給執行中的伺服器，由伺服器驗證並回應。可透過對外 HTTPS 連到帳戶伺服器的伺服器，會使用安裝時建立的僅供續期權杖，在到期前自動續期。續期失敗時會保留目前的憑證直到到期，稍後再重試。

## 憑證遭拒絕時
<!-- proof: cert-at-boot, no-signing-without-cert, free-tier-relay -->

憑證格式錯誤、是為其他金鑰簽發，或並非由 Rediacc 簽署時，伺服器會在啟動時拒絕它。伺服器接著將它擱置、繼續執行，且不簽署任何授權：授權請求會收到 503 `DELEGATION_CERT_REFUSED`，`rdc server status` 顯示 `cert REFUSED (reason)`。狀態中也會顯示 Free 方案，但在此狀態下，伺服器只能將免費授權的請求轉送給 Rediacc，這需要網際網路連線。請以有效憑證執行 `rdc server cert apply` 來修復。

已過期的憑證仍保持載入，但伺服器不會用它簽署任何授權。授權請求會收到 503 `DELEGATION_CERT_EXPIRED`。機器也會拒絕先前以同一張憑證簽發的授權。`repo create`、`repo fork`、`repo commit`、`repo merge`、`repo promote`、`repo resize`、`repo expand`、`repo push`、`repo pull`、`repo migrate` 與排程備份會停止，直到套用有效憑證並續期授權。`repo up`、`repo exec`、`repo down` 與重新啟動後的自動啟動仍可運作，執行中的服務會繼續執行。

| 原因 | 起因 |
|---|---|
| `malformed` | 檔案不是有效的憑證 |
| `bad-signature` | 並非由設定的上游金鑰簽署 |
| `wrong-key` | 是為與此伺服器不同的金鑰簽發 |
| `expired` | 已超過有效期限 |
| `not-newer` | 不比目前生效的憑證新 |
| `other-subscription` | 屬於另一個訂閱 |
| `chain-ahead`、`chain-fork` | 與伺服器的本機簽發帳本不符 |
| `no-upstream-key` | 伺服器沒有可用來驗證的上游金鑰 |

## 安全特性

委派模型可防範偽造授權（伺服器只能在方案限制內簽署）、跨部署共用憑證（續期後的憑證只適用於提出請求之伺服器的授權鏈）、以多套安裝繞過配額（每個訂閱一張憑證）以及授權鏈回溯。續期權杖只能用於續期。

它無法防範地端伺服器的私密金鑰外洩，外洩的私密金鑰在憑證到期前都能簽署授權。請撤銷憑證，為新金鑰簽發新憑證，並將舊金鑰簽署的授權視為可疑。上游主金鑰是信任根。

## 相關內容

- [地端部署安裝](/zh-Hant/docs/on-premise)
- [地端部署的離線安裝與 CLI](/zh-Hant/docs/on-premise-offline)
- [授權鏈與委派](/zh-Hant/docs/license-chain)
- [訂閱與授權](/zh-Hant/docs/subscription-licensing)
