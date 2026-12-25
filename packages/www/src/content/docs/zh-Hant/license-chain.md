---
title: "授權鏈與委派"
description: "Rediacc 如何讓授權簽發紀錄的竄改可被偵測，以及地端部署的委派簽署如何運作。"
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8
language: zh-Hant
sourceHash: "b022967ff67ec012"
---

# 授權鏈與委派

帳戶伺服器簽發的每一份授權都記錄在只能附加的帳本中，每筆紀錄都以密碼學方式與前一筆連結。竄改、重放與授權共用因此能在機器本身偵測出來。地端部署以委派憑證擴充這套機制，讓本機伺服器在訂閱的限制內簽署授權。

## 授權鏈防範什麼

- **遭跳過或重新排序的紀錄。** 序號在每個訂閱內單調遞增。
- **遭修改的歷史。** 每筆紀錄綁定之前所有紀錄，因此變更任何一份過去的授權，都會使其後全部失效。
- **伺服器回溯。** 每台伺服器上的 Rediacc 代理程式會記住每個儲存庫看過的最高序號，因此回到過去狀態的伺服器會遭拒絕。

機器會拒絕任一項檢查失敗的授權，並回報原因。重新驗證已安裝的授權會被接受，因此儲存庫每次都能正常啟動。

## 機器檢查什麼

| 檢查 | 失敗代表 |
|---|---|
| 簽章有效 | 授權遭偽造或變造 |
| 序號不低於上次看到的序號 | 伺服器回溯了授權鏈 |
| 重複的序號帶有相同的鏈雜湊值 | 分叉的授權鏈重複使用了序號 |
| 鏈雜湊值與授權內容相符 | 鏈上紀錄遭修改 |

只有以完整等級驗證的操作才會讀取或推進已記錄的鏈狀態。啟動儲存庫永遠不會改變它。請參閱[各項操作需要什麼](/zh-Hant/docs/subscription-licensing-operations)。

## 授權如何簽發與續期

工作站在通過身分驗證的狀態下要求授權，伺服器以下一個序號簽署。續期由機器執行，機器不持有任何帳戶認證資訊：已安裝的授權本身就是權利證明。續期保留儲存庫身分，並取得新的有效期間。續期永遠不會因機器數量而遭拒絕，但新授權可能會。請參閱[機器上的授權續期](/zh-Hant/docs/subscription-licensing-renewal)。

續期可能以下列代碼之一遭拒絕。遭拒絕時，已安裝的授權不受影響。

| 代碼 | 意義 |
|---|---|
| `INVALID_LICENSE_SIGNATURE` | 簽章或鏈雜湊值與伺服器紀錄不符 |
| `INVALID_LICENSE_PAYLOAD` | 授權格式錯誤 |
| `DELEGATION_CERT_INVALID`、`DELEGATION_CERT_EXPIRED`、`DELEGATION_CERT_REVOKED` | 附帶的委派憑證驗證失敗、已失效或已撤銷 |
| `LICENSE_IDENTITY_MISMATCH` | 機器不是獲授權的那一台，且 40 天寬限期已過 |
| `SUBSCRIPTION_LAPSED`、`GRACE_PERIOD_ENDED` | 訂閱需要處理 |
| `MACHINE_REMOVED` | 機器已從帳戶中移除。請參閱[為何續期遭拒](/zh-Hant/docs/subscription-licensing-renewal#why-a-renewal-is-refused) |
| `REPO_GUID_OWNERSHIP_CONFLICT` | 儲存庫屬於另一個訂閱 |
| `LICENSE_RENEWAL_FAILED` | 任何其他失敗 |

## 地端部署的委派
<!-- proof: delegated-key, one-active -->

地端伺服器以自己的金鑰簽署授權，並由上游帳戶伺服器簽發的委派憑證授權。Rediacc 代理程式驗證兩個層級：先確認憑證來自 Rediacc，再依憑證驗證授權。若授權超出憑證中的方案、儲存庫大小或簽發總數，或在憑證失效後使用，機器會拒絕它。地端伺服器本身會計算機器數與每月簽發數。每個訂閱只有一張有效憑證，客戶在入口網站的 **/account/delegation-certs** 管理它。

有效期限、方案預設值、單一有效憑證的強制規定以及入口網站流程，請參閱[委派憑證](/zh-Hant/docs/license-chain-delegation)。離線續期、分叉偵測與稽核請參閱[實體隔離環境的續期與稽核](/zh-Hant/docs/license-chain-air-gapped)。

## 相關內容

- [委派憑證](/zh-Hant/docs/license-chain-delegation)
- [實體隔離環境的續期與稽核](/zh-Hant/docs/license-chain-air-gapped)
- [地端部署安裝](/zh-Hant/docs/on-premise)
- [訂閱與授權](/zh-Hant/docs/subscription-licensing)
- [發行通道](/zh-Hant/docs/release-channels)
