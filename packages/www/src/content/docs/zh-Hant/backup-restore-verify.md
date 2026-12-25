---
title: "驗證與修復備份"
description: "確認快照能夠還原、證明磁碟金鑰有效、修復損壞的區塊、搶救剩餘資料，以及閱讀失敗警示。"
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.5
language: zh-Hant
sourceHash: "c85e91efbd4a61a6"
---

# 驗證與修復備份

上傳成功的快照，還不代表是能還原的快照。每個快照都帶有驗證狀態，下列檢查會改變這個狀態。

| 狀態 | 由何者設定 | 證明什麼 |
|-------|--------|--------|
| `unverified` | 每個新快照 | 尚未證明任何事 |
| `verified` | 執行後的抽查、`--deep`，或未發現問題的 `--store` 檢查 | 錨點或已儲存的區塊與其雜湊相符 |
| `proven` | `rdc backup check` 或 `--restore-test` | 磁碟金鑰能開啟實際內容 |
| `failed` | 任何發現問題的檢查 | 不可依賴 |

`failed` 快照會維持失敗狀態，直到讀取相同資料的檢查通過為止。保留政策也會保留每個串流最新的 `verified` 與最新的 `proven` 快照，刪除任一者都會被拒絕。

## 執行檢查

```bash
rdc backup verify my-app --deep
rdc backup verify my-app --store
rdc backup verify my-app --restore-test
rdc backup check my-app
```

- `--deep` 在機器上重新計算每個區塊的雜湊。
- `--store` 讓伺服器重新計算每個已儲存區塊的雜湊，並指出遺失或損毀的區塊。檢查範圍涵蓋儲存庫及其分叉，以及它在其他機器上的副本，因為它們共用區塊。
- `--restore-test` 從儲存區以臨時名稱還原錨點的快照、比對後刪除副本。來源機器空間不足時，可用 `--restore-to <machine>` 改在他處執行。
- `rdc backup check` 取得此儲存庫在其機器上的最新快照，用磁碟金鑰開啟其清單，並將一個檔案還原到暫存目錄。分叉請以 `name:tag` 指定。`--path <file>` 指定檔案。沒有儲存清單的快照不會是 `proven`。

前三者不能合併使用。排程單元不持有任何磁碟金鑰，因此 `check` 與 `--restore-test` 要從 CLI 執行。每月執行一次 `check`、每季執行一次 `--restore-test`，是合理的頻率。

## 排程驗證

`rdc backup schedule` 會設定在每次執行後隨機抽查區塊，並加入一個每日計時器，每次完整驗證一個儲存庫，依序輪流處理所有儲存庫。策略的 `verify` 設定段可調整此行為。

## 在每台機器上證明可以還原

從未完整跑過一次備份與還原的機器，不算有備份。

1. 執行 `rdc backup snapshot my-app`。
2. 用 `rdc backup manifests my-app -o json` 確認。
3. 執行 `rdc backup restore my-app@server-1 -m server-1 --as my-app-drill --at <snapshot-id>`。
4. 比對副本，然後執行 `rdc repo delete my-app-drill --yes`。

運作中的儲存庫不會受到影響。在這項測試通過之前，請讓原有的備份方式繼續執行。

## 修復與搶救

```bash
rdc backup repair my-app --dry-run
rdc backup repair my-app
rdc backup restore my-app@server-1 -m server-1 --at <snapshot-id> --as my-app-salvage --salvage
```

`repair` 讓伺服器重新讀取每個受損物件，只有仍然有誤時才刪除，再從機器的錨點重新上傳該區塊。有備份正在使用該儲存庫沿革時，它會拒絕執行；它會將受影響的快照標記為 `failed`，錨點缺少區塊時以非零狀態結束。`--dry-run` 不做任何變更。

`--salvage` 用於無法修復的快照。它只能還原到新名稱，將壞區塊寫成空洞，依位元組範圍列出，並以非零狀態與 `restored-damaged` 結束。儲存庫加密標頭中若有空洞，映像檔就無法開啟；但未涉及壞區塊的單一檔案仍可用 `--path` 還原。

## 清單金鑰

快照清單以公鑰密封，該公鑰由 CLI 在部署排程時安裝。`rdc backup toc-key sync my-app --dry-run` 會檢查它，`--replace` 可換成另一把。沒有清單的快照仍可完整還原。

## 失敗警示

快照或驗證失敗，或串流停止回報時，帳戶會收到每日摘要郵件，每個訂閱每天一封，可在入口網站「通知」頁面的備份健康狀態偏好設定中控制。`rdc machine health` 會顯示失敗的驗證，並以非零狀態結束。保護目標另有自己的警示，請參閱[關鍵層級備份](/zh-Hant/docs/backup-restore-critical)。

## 相關內容

- [備份與還原](/zh-Hant/docs/backup-restore)
- [備份快照](/zh-Hant/docs/backup-restore-snapshots)
