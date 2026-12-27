---
title: "備份保留期限與儲存空間"
description: "宣告要保留多少快照歷史、延遲破壞性要求，並查看使用中與等待中的儲存空間。"
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.4
language: zh-Hant
sourceHash: "c50ad125a89c5353"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# 備份保留期限與儲存空間

伺服器會在區塊儲存區上強制執行保留政策，因此不需要在用戶端進行清理。政策屬於一個儲存庫沿革：儲存庫與其分叉共用一份歷史，以名稱設定的政策涵蓋整個家族。每個備份串流（一台機器上的一個儲存庫）也會單獨受到保護，因此保留政策永遠不會移除某個串流最新的快照或其目前的錨點，分叉清理自己的歷史也不會占用另一個串流的最低保留量。

未宣告任何政策時，套用伺服器或方案的預設值。

## 宣告政策

```bash
rdc backup retention my-app
rdc backup retention preview my-app
rdc backup retention set my-app --keep-daily 7 --keep-weekly 4 --keep-monthly 6
rdc backup retention set my-app --stream <stream-id> --keep-last 3
rdc backup retention clear my-app
```

1. 用 `rdc backup retention my-app` 查看目前生效的政策及其來源。不指定名稱時，此指令只列出已設定的政策，應用程式與其分叉列在同一行。
2. 執行 `preview`，查看下一次清掃會刪除什麼以及可釋放多少空間。不會刪除任何內容。
3. 執行 `set` 並至少指定一項規則。`set` 會取代所有規則，因此每次都要傳入完整的政策；不帶任何規則的 `set` 會遭拒絕。
4. 執行 `clear` 可回到預設值。之後套用預設值，而預設值同樣會刪除較舊的備份。若設有延遲刪除期間，變更可能稍後才生效。

| 規則 | 保留內容 |
|------|-------|
| `--keep-last <n>` | 最近的快照 |
| `--keep-hourly`、`--keep-daily`、`--keep-weekly`、`--keep-monthly`、`--keep-yearly <n>` | 那麼多個時段中，每個時段最新的快照 |
| `--keep-within <duration>` | 串流最新快照往前該時間範圍內的所有快照，例如 `24h` |
| `--stream <id>` | 將政策套用到單一串流 |

備份策略可以包含其儲存庫的保留政策：`rdc backup strategy set daily --retention last=7,daily=7,weekly=4,monthly=6`，而 `--retention none` 會移除它。它套用到策略本身所涵蓋的應用程式。只涵蓋分叉的策略不會設定任何政策，因為分叉與其應用程式共用歷史。基於同樣的原因，應用程式上的政策也會移除其分叉的舊備份。

當兩個政策不同的策略涵蓋同一個應用程式時，兩個政策都不會傳送，`rdc backup schedule` 會列出這兩個策略。請讓它們使用相同的 `--retention`、將應用程式從其中一個排除，或用 `retention set` 直接為應用程式設定政策。已經生效的政策在此之前維持有效，`rdc backup retention clear my-app` 則回到預設值。

最新幾份通過檢查的快照也會受到保護，請參閱[驗證與修復](/zh-Hant/docs/backup-restore-verify)。

單一快照可用 `rdc backup snapshots delete my-app <snapshot-id>` 刪除，只有它使用的資料會在下一次垃圾回收時釋放。以應用程式名稱刪除分叉的快照會被拒絕，因此請指定分叉的名稱，例如 `my-app:test`。當快照所屬的儲存庫已不在設定檔中時，須由人在終端機上刪除該快照，並輸入快照 id。只剩下應用程式的分叉時，`rdc backup purge --lineage <id>` 也是如此。

## 刪除儲存庫之後

| 刪除的對象 | 其雲端備份 |
|---------|-------------------|
| 應用程式 | 在其機器保留磁碟期間（至少 7 天），快照維持原狀。之後再經過[延遲刪除期間](#delayed-destruction)後，最新的快照保留 90 天，之後到期。使用 `rdc repo delete my-app --now --purge-backups` 時，所有快照會在該期間結束時刪除 |
| 分叉 | 備份會保留並計入方案配額，直到被刪除為止 |

已刪除分叉的快照與其應用程式的快照存放在一起。須由人依上述方式逐一刪除。`rdc backup purge my-app` 會在延遲刪除期間結束時，一併刪除全部快照，連同該應用程式的所有備份。

## 延遲銷毀

```bash
rdc backup immutability show
rdc backup immutability set 7
rdc backup undelete <snapshot-id>
```

設定 `D` 天（0 到 30，預設為 7）的期間後，刪除快照、永久清除儲存庫（`rdc backup purge`）以及讓保留量變少的保留政策變更，都會等待 `D` 天，在此之前可用 `undelete` 或 `purge --cancel` 復原。已刪除的快照在等待期間仍可還原，擁有者與管理員會立即收到通知。讓保留量變多的變更會立即生效。永久清除會在期間結束時刪除資料。刪除快照或讓保留量變少的變更之後，資料會在請求提出後 `D + 7` 天移除。

限制：此期間由帳戶伺服器強制執行，而非物件儲存服務，因此這並不是 WORM 儲存。它無法防範擁有者或管理員等到期限結束，只有單一目的地時，也無法防範儲存空間本身遺失。

## 使用中與等待中的儲存空間

`rdc backup usage` 回報兩個數字。使用中是保留的快照可以還原的資料量，只有它計入方案配額。等待中是已沒有任何保留快照指向的儲存空間，刪除前保留 7 天寬限期，不收費。

等待中的儲存空間上限為方案配額的兩倍。超過上限時，在 60 分鐘內提交過的串流，新的上傳會遭拒絕，直到該空間清出為止，該次執行即未達成其[保護目標](/zh-Hant/docs/backup-restore-critical)。以每小時一次或更低頻率執行的串流永遠不會被拒絕。`rdc backup reconcile --check` 會比對已儲存位元組帳本與儲存區，有差異時以結束代碼 1 結束。

## 相關內容

- [備份與還原](/zh-Hant/docs/backup-restore)
- [清理](/zh-Hant/docs/pruning)
- [備份目的地](/zh-Hant/docs/backup-destinations)
