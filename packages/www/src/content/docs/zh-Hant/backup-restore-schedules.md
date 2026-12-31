---
title: "排程備份"
description: "定義具名的備份策略、綁定到機器、以排程的形式部署到機器上，並執行、檢視或取消備份。"
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.7
language: zh-Hant
sourceHash: "936f111711ac67ed"
---

# 排程備份

策略是一個具名的排程，包含備份模式、選用的頻寬上限、儲存庫篩選條件與保留政策。策略會綁定到機器，部署時會把綁定的策略轉成機器上的排程計時器。

常見的設定是：每小時對每個原始儲存庫執行熱備份策略，另外每週對需要[應用程式一致性快照](/zh-Hant/docs/backup-restore-cold)的儲存庫執行冷備份策略。共用的區塊只儲存一次。

## 定義策略

```bash
rdc backup strategy set hourly-hot --destination hosted --cron "0 * * * *" --mode hot --bwlimit 20M --enable
rdc backup strategy set weekly-cold --destination hosted --cron "15 3 * * 0" --mode cold --include orders,mail --enable
```

| 選項 | 作用 |
|--------|--------|
| `--destination <name>` | 目的地的標籤。加上 `--target <storeId>` 可選擇儲存區，請參閱[備份目的地](/zh-Hant/docs/backup-destinations) |
| `--cron <expression>` | 排程，例如 `"0 2 * * *"` |
| `--mode <hot\|cold>` | 備份模式 |
| `--bwlimit`, `--read-bwlimit`, `--cpu-limit` | 上傳、磁碟讀取與 CPU 上限。`none` 可清除後兩項 |
| `--include <repos>`, `--exclude <repos>` | 以逗號分隔的篩選條件。設定其中一個會清除另一個，`none` 會清除篩選條件 |
| `--include-forks`, `--no-include-forks` | 同時備份策略所涵蓋的每個儲存庫的分叉。預設關閉 |
| `--retention <spec>` | 例如 `last=7,daily=7,weekly=4,monthly=6`。`none` 會移除它。套用到哪些應用程式，請參閱[宣告政策](/zh-Hant/docs/backup-restore-retention#declare-a-policy) |
| `--rpo`, `--repo-rpo`, `--repo-cell-size` | 請參閱[關鍵層級備份](/zh-Hant/docs/backup-restore-critical) |
| `--enable`, `--disable` | 啟用或停用策略 |

儲存策略時，未知的名稱會被拒絕。

使用 `rdc backup strategy list` 列出策略，使用 `rdc backup strategy show <name>` 檢視策略。使用 `rdc backup strategy remove <name>` 移除策略，加上 `--unbind` 可同時從所有機器移除，或加上 `--destination <name>` 只移除一個目的地。

## 原始儲存庫與分叉

策略備份的是原始儲存庫。分叉是供您操作的副本，因此是否備份由您決定。不加 `--include` 時，策略涵蓋資料儲存區上的所有內容，但設定檔中記錄的分叉除外。設定檔不認得的儲存庫仍在涵蓋範圍內。

| 要備份的對象 | 使用 |
|------------|-----|
| 一個原始儲存庫 | `--include orders` |
| 一個分叉 | `--include orders:test` |
| 一個原始儲存庫及其分叉 | `--include 'orders:*'` |
| 所有分叉 | `--include-forks` |

`--include` 會把策略限定在它列出的名稱。要在涵蓋所有內容的策略中加入一個分叉，請用 `--repo-rpo orders:test=24h` 為該分叉設定目標，或另建第二個策略。`--exclude orders` 會排除原始儲存庫，`--exclude 'orders:*'` 則連它的分叉一併排除。

在電腦上用 rdc 建立、刪除或提升分叉，會更新已部署的排程。如果指令是透過代管服務執行的、備份正在執行中，或計時器中沒有指定任何帳戶伺服器，排程會維持原狀。此時 rdc 會告知您，執行 `rdc backup schedule -m server-1` 即可更新排程。提升之後，原始儲存庫仍保有它的備份，內容改為提升後的資料。

在設定檔中刪除原始儲存庫或重新命名分叉時，該分叉可能變成原始儲存庫，而計時器仍然把它排除在外。`rdc backup status` 會指出這樣的應用程式，並以代碼 1 結束。

以 rdc 4.0.1 部署的排程也會備份分叉。更新之後，請用當初部署它的設定檔執行一次 `rdc backup schedule -m server-1`。執行時會先列印保留下來的原始儲存庫與被排除的分叉，`--dry-run` 則列印相同內容但不做任何變更。在此之前一直有備份的分叉，會在警告中連同其 ID 一併列出，因為其中某個分叉在另一個設定檔中可能是原始儲存庫。已經儲存的快照不會被刪除。

使用 `--include-forks` 之前，請在共用該設定檔的每台電腦上更新 rdc：rdc 4.0.1 在儲存設定檔時會捨棄這項設定。

## 綁定與部署

沒有綁定到任何機器的策略永遠不會部署。綁定只變更本機設定檔，因此在部署之前，機器不受影響。

1. 綁定：`rdc backup strategy bind hourly-hot --machine server-1`。要解除綁定，請用 `unbind`。
2. 預覽：`rdc backup schedule -m server-1 --dry-run`。它會將每個策略列為 `created`、`updated`、`unchanged` 或 `removed`。
3. 部署：`rdc backup schedule -m server-1`。每次變更策略或綁定後，請重新執行。最後一個策略停用或解除綁定後，此指令會從機器上移除計時器。在那之前，計時器會繼續執行。指令會先詢問，因為這會停止該機器上的所有排程備份，而另一個設定檔的計時器看起來可能一樣。指令稿以 `--adopt-origin` 確認。

部署只會處理內容有變更的排程，因此重複執行不會做任何事。如果即將變更的策略正在執行備份，部署會停止，並提示您取消備份或加上 `--force`；後者會在下一次觸發時套用變更，而不會中止目前的執行。`--reset-failed` 會在部署成功後清除機器上先前執行失敗的紀錄；此選項預設關閉，讓先前的失敗仍能被警示系統看到。

部署會將新的計時器與機器上的計時器比較。它會列出每個備份頻率將會降低的原始儲存庫，並附上變更前後的最長間隔或每週備份次數。一小時內的多次備份算作一次。由人操作時會收到告知並繼續部署，AI 代理程式則會遭拒絕。在機器上用 `systemctl edit` 設定的時間維持有效，且不納入比較。


## 執行、檢視與取消

```bash
rdc backup run weekly-cold -m server-1
rdc backup status -m server-1
rdc backup cancel weekly-cold -m server-1
```

`run` 會立即開始備份，即使尚未部署任何計時器也可以。`status` 顯示計時器、最近的結果，以及每個目的地一列的資訊，並列出自身備份已停止的每個儲存庫。沒有任何排程涵蓋的分叉會標示為選用，不算是問題。省略策略名稱即對所有策略操作。

## 不要把大型儲存庫放在頻繁執行的策略中

可完全重新產生的大型儲存庫，或備份時間會超過排程間隔的儲存庫，應透過 `--include` 放在每週策略中，因為一次執行若超過間隔，這段期間的計時器觸發都會被略過（[冷快照](/zh-Hant/docs/backup-restore-cold)）。通常只備份原始來源就夠了。

## 儲存池空間與中斷

每次執行都以資料儲存區當下的快照為基礎，因此在儲存庫持續寫入時，資料仍保持一致。執行結束前，該快照會保留共用區塊，所以刪除與[修剪（trim）](/zh-Hant/docs/repositories-storage#reclaim-space-with-trim)能釋放的空間較少。[儲存空間健康狀態報告](/zh-Hant/docs/monitoring#storage-health)會顯示被保留了多少空間。停止或重新開機會中斷傳輸，下一次執行會從已儲存的區塊繼續。

## 相關內容

- [備份與還原](/zh-Hant/docs/backup-restore)
- [備份目的地](/zh-Hant/docs/backup-destinations)
- [備份保留期限與儲存空間](/zh-Hant/docs/backup-restore-retention)
