---
title: "各項操作需要什麼"
description: "哪些儲存庫操作需要有效授權、訂閱結束後哪些功能仍可運作，以及授權發生問題時如何復原。"
category: "Guides"
tags:
  - account
subcategory: account
order: 7.2
language: zh-Hant
sourceHash: "2aae94fb62c6febe"
---

# 各項操作需要什麼

儲存庫授權將一個儲存庫綁定一台機器和一份訂閱。操作分為四個檢查層級，層級決定過期的授權或失效的訂閱會擋下什麼。

| 層級 | 操作 | 是否檢查到期 |
|---|---|---|
| Provisioning | `repo create`、`repo fork`、`repo commit` | 是，且會先核發授權 |
| Full | `repo resize`、`repo expand`、`repo merge`、`repo promote`、`repo push`、`repo pull`、`repo migrate`、排程備份 | 是 |
| Operate | `repo up`、`repo up --all`、`repo exec`、重新開機時的自動啟動 | 否 |
| None | `repo down`、`repo delete`、列出與唯讀指令 | 不需要授權 |

簽章、機器綁定與儲存庫綁定在每個層級都會強制檢查。Operate 層級只放寬時間期限，因此過期的授權永遠無法阻止儲存庫執行或關閉。

超過方案上限的機器不會接受新工作；正在執行的工作照常繼續。請參閱[機器與叢集](/zh-Hant/docs/subscription-licensing-slots)。

## 訂閱結束之後

執行中的儲存庫繼續運作。其他一切適用兩條規則：

- **需要帳戶伺服器的操作**立即停止，因為伺服器拒絕簽署：`create`、`fork` 以及任何重新整理或續期。
- **只需要已安裝之有效授權的操作**會持續到授權完全過期為止：`resize`、`expand` 和備份傳輸。儲存庫的授權在訂閱結束日起 60 天後完全過期。分叉的授權最長只有 7 天，因此分叉很多的機器依賴[自行續期](/zh-Hant/docs/subscription-licensing-renewal)。

因此，訂閱失效後，立即無法再新增儲存庫；現有儲存庫則在 60 天後無法再擴充。

## 離線機器

驗證在機器上進行，因此執行指令不需要連線到帳戶伺服器。簽章驗證無法停用。過期的授權必須在 `resize` 或 `expand` 之前更換，可從工作站更換，或由機器自行續期。

## 搬移虛擬機器

機器 ID 由硬體識別碼推導而來，當供應商遷移虛擬機器時會改變。授權自核發之日起 40 天內有效，即使機器 ID 已不再相符也一樣。在這段期間內重新整理，會將它綁定新 ID。若方案是免費提供給從未付款的組織，此寬限期為 72 小時。在這段期間內，儲存庫持續執行，不需手動處理；重新整理之後，搬移後的機器在[機器數量](/zh-Hant/docs/subscription-licensing-slots)上視為同一台機器。可用 `rdc machine status <machine> --system --licenses` 檢查。

## 從失敗中復原

| 結果 | 行為 |
|---|---|
| `missing` | `rdc` 視需要先完成帳戶授權，再重新整理授權並重試一次。在剛分叉的資料儲存區中首次使用時屬正常現象 |
| `expired` | `rdc` 重新整理授權並重試一次 |
| `machine_mismatch` | 失敗；請從目前的機器重新核發 |
| `repository_mismatch` | 失敗；請用 `rdc plan refresh` 明確重新整理授權 |
| `identity_mismatch` | 失敗；儲存庫與已安裝的授權不符，例如授權檔案是從另一個資料儲存區複製的 |
| `invalid_signature`、`sequence_regression` | 視為完整性問題而失敗 |
| `cert_expired` | Provisioning 和 Full 層級的所有操作都會失敗，`repo up` 和自動啟動照常運作。請續期委派憑證 |
| `cert_invalid` | 失敗；修正違反的限制後重新核發憑證 |

失敗的情況不會消耗帳戶的重新整理或核發呼叫次數。

## 相關內容

- [訂閱與授權](/zh-Hant/docs/subscription-licensing)
- [授權鏈與委派](/zh-Hant/docs/license-chain)
- [儲存庫](/zh-Hant/docs/repositories)
