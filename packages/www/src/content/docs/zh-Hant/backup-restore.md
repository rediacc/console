---
title: "備份與還原"
description: "將加密儲存庫快照到區塊儲存空間，只上傳變更的區塊，每個快照都能直接還原；也可以在另一台機器上保留副本。"
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7
language: zh-Hant
sourceHash: "0d2da61a5cca09fd"
---

# 備份與還原

Rediacc 會備份加密儲存庫，並可在同一台或不同的機器上還原。離開機器的資料都是密文，還原時需要設定檔中該儲存庫的磁碟金鑰。

有兩條彼此獨立的路徑。用其中一種方式備份儲存庫，並不會同時用另一種方式備份。

| 路徑 | 指令 | 用途 |
|------|---------|-----|
| 快照到區塊儲存空間 | `rdc backup snapshot` | 可回溯的歷史紀錄。主要路徑 |
| 另一台機器上的副本 | `rdc repo push`、`rdc repo pull` | 在自己直接掌控的硬體上保存目前狀態。不需要雲端帳戶 |

## 建立快照

```bash
rdc backup snapshot my-app
rdc backup manifests my-app
rdc backup usage
```

第一次執行會上傳每一個寫入過的區塊。之後的執行只上傳儲存區尚未保有的區塊，每個快照都能直接還原，不需要一連串的增量。快照需要機器能連線到的帳戶伺服器，以及已授權的儲存庫；缺少任一項，指令就會被拒絕，`--dry-run` 也一樣。請參閱[快照](/zh-Hant/docs/backup-restore-snapshots)。

## 還原

`rdc backup restore` 會把備份變成可運作的儲存庫。從區塊儲存空間還原，或從 push 留在機器上的副本還原，用的都是這個指令。

**復原的第一守則：** 絕對不要在客戶唯一的副本上操作。先製作副本，再還原到新的位置。

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-yesterday --at <snapshot-id> --up
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

1. 用 `rdc backup manifests my-app -o json` 列出完整的快照 id；表格只顯示簡短形式。清單中也包含其分叉的快照，以及它先前所在機器的快照，每個快照都附上所屬的儲存庫和機器。
2. 用 `--at` 選定時間點，可以填快照 id 或 RFC 3339 時間。時間會對應到此儲存庫在這台機器上、該時間點或之前最新的快照；若沒有更早的快照則會被拒絕。還原在讀取任何內容之前，會先說明快照來自哪個儲存庫、哪台機器和什麼時間。若快照屬於另一個儲存庫（例如分叉），指令會先詢問；沒有終端機時則會停止。
3. 用 `--as` 為結果命名。以新名稱還原不會覆寫任何內容，已存在的名稱會被拒絕。
4. 加上 `--up`，可在傳輸完成後部署儲存庫。

在放置任何內容之前，還原作業會先用設定檔中的磁碟金鑰試開組裝好的映像檔。失敗時不會放置任何內容，下載的資料會保留在暫存區供重試。`--allow-unopenable` 可放置磁碟金鑰變更之前的映像檔。

儲存在 Rediacc 中的機密不會隨還原回來：請不要加 `--up`，先用 `rdc repo secret set <repo> --key <KEY> --value - --current ""` 重新設定，再用 `rdc repo up <repo>` 啟動儲存庫。請參閱[儲存庫機密](/zh-Hant/docs/repositories-secrets)。

| 旗標 | 效果 |
|------|--------|
| `--from <storeId>` | 只讀取指定的儲存區，不改用其他儲存區。請參閱[備份目的地](/zh-Hant/docs/backup-destinations) |
| `--any-stream` | 搭配 `--at`，同時列出分叉與其他機器的備份，並詢問要使用哪一個。沒有終端機時，指令會列出清單後停止；搭配快照 id 時，此旗標用來確認指的是另一個儲存庫 |
| `--path <file-or-dir>` | 搭配 `--at`，只還原該路徑 |
| `--to <dir>` | 搭配 `--path`，指定放置位置 |
| `--no-seed` | 從儲存區抓取每一個區塊，藉此證明儲存區可讀取 |
| `--salvage` | 搭配 `--as`，略過遺失的區塊繼續還原。請參閱[驗證與修復](/zh-Hant/docs/backup-restore-verify) |

在全新的機器上，[設定檔儲存空間](/zh-Hant/docs/config-storage)可以把磁碟金鑰帶回來。

備份只能用其儲存庫的磁碟金鑰打開，帳戶從不以可讀形式持有該金鑰。磁碟金鑰位於建立儲存庫的那台工作站的設定檔中。

- **有設定檔儲存空間時。** 執行 `rdc auth login`，再執行 `rdc vault enable`，加入新機器，然後還原。解鎖金鑰或復原碼可開啟儲存空間。
- **沒有設定檔儲存空間時。** 將舊工作站的設定檔或該檔案的備份複製到設定檔目錄，並以 `--config <name>` 指定該檔案。若這個設定檔沒有任何副本留下，就沒有人能打開儲存庫的備份。只要在設定檔遺失之前執行過 `rdc vault enable`，就能避免這種情況。

## 保留期限

伺服器依每個儲存庫沿革的保留政策清理快照。用 `rdc backup retention set my-app --keep-daily 7 --keep-weekly 4` 宣告政策。規則、預覽與延遲刪除的說明請見[備份保留期限與儲存空間](/zh-Hant/docs/backup-restore-retention)。

## 代管備份儲存空間

入口網站位於 `/account/backup-storage` 的「儲存空間」頁面，會顯示代管備份用量與方案額度的對照，以及使用這些空間的儲存庫。使用 免費授權的機器沒有代管備份。超過額度時，現有備份會保留，但會阻擋新的上傳，直到用量下降或方案額度提高。

## 本節內容

- [快照](/zh-Hant/docs/backup-restore-snapshots)：運作方式、成本與限制。
- [冷快照](/zh-Hant/docs/backup-restore-cold)：應用程式一致的執行。
- [機器對機器複製](/zh-Hant/docs/backup-restore-machine-copy)：push、pull 與遷移。
- [保留期限與儲存空間](/zh-Hant/docs/backup-restore-retention)：政策、延遲刪除、用量。
- [驗證與修復](/zh-Hant/docs/backup-restore-verify)：分級驗證、磁碟金鑰檢查、搶救。
- [關鍵層級備份](/zh-Hant/docs/backup-restore-critical)：目標、掛鉤、區塊大小。
- [排程備份](/zh-Hant/docs/backup-restore-schedules)：策略與計時器。

## 相關內容

- [備份目的地](/zh-Hant/docs/backup-destinations)
- [備份下載](/zh-Hant/docs/backup-download)
- [清理](/zh-Hant/docs/pruning)
