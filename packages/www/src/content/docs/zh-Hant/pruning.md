---
title: "清理（Pruning）"
description: "移除孤立的資料儲存區殘留檔案、未知的儲存庫映像檔與本機設定檔中的殘留項目，以回收磁碟空間並讓狀態保持一致。"
category: "Guides"
tags:
  - storage
  - operations
subcategory: data-protection
order: 12
language: zh-Hant
sourceHash: "75b4727cea984677"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# 清理

清理會移除與現存資源不再相符的狀態。兩個指令涵蓋兩個範圍，任一個都可單獨執行。兩者預設都會直接套用變更，因此請先執行 `--dry-run`。試執行不會寫入任何內容，機器上和設定檔中都不會。

| 指令 | 清理內容 |
|---|---|
| `rdc machine prune <machine>` | 機器上的資料儲存區殘留檔案，並可選擇清理孤立或未知的儲存庫映像檔 |
| `rdc config prune` | 本機設定檔中的殘留項目：憑證快取、過期的封存項目、懸空參照 |

區塊儲存區（chunk store）中的快照不在這裡清理。伺服器依[保留政策](/zh-Hant/docs/backup-restore-retention)清理它們。要回收使用中儲存庫內部的空間，請使用 [`rdc repo trim`](/zh-Hant/docs/repositories-storage#reclaim-space-with-trim)。

## 清理機器上的殘留

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

基本執行會清理已刪除的儲存庫留下的東西：空的掛載目錄、過期的鎖定檔、中斷的備份執行留下的快照、孤立的 VS Code 沙箱、孤立的防火牆鏈，以及不再使用中的儲存庫所留下的孤立 SSH `authorized_keys` 項目。有些類別清理後才會露出其他項目，因此第二次執行可處理連鎖殘留。乾淨的資料儲存區在試執行結束時會顯示 `No orphaned resources found. Datastore is clean.`

### 刪除儲存庫映像檔

另有兩個需明確指定的旗標，也會刪除儲存庫映像檔。兩者都會先檢查：機器上已掛載或執行中的儲存庫會被回報並略過，`--force-delete-mounted` 可覆寫此行為。

- `--orphaned-repos` 範圍較粗略。只要 `~/.config/rediacc/` 中沒有任何設定檔提及某個映像檔，就會將其刪除，其他工具建立的分叉也包括在內。
- `--prune-unknown` 範圍精準，是例行清理的首選。它只刪除不在上述任何一個設定檔中、且在機器的狀態鏡像中沒有分叉標記的映像檔。

任一設定檔指名的映像檔絕不會被刪除，設定檔中某個分叉所源自的映像檔也不會。若要移除這樣的父映像檔，請先刪除它的分叉：執行時會列出這些分叉的名稱。已刪除儲存庫的映像檔只會在執行刪除的那台機器上移除。在其他機器上，不論 `--force` 或 `--grace-days` 如何指定，映像檔都會保留，執行時會列出在該處刪除它的指令：`rdc repo admin orphan delete <guid>@<machine>`。若封存項目沒有記載儲存庫是在哪裡刪除的，處理方式相同。`--force` 只會結束封存映像檔的寬限期，不會略過任何詢問。儲存在帳戶伺服器上的設定檔，伺服器端副本與本機檔案都會讀取，因此尚未上傳的本機修改也算數。只要有設定檔無法讀取，就會拒絕執行，加上 `--force` 也一樣，指令以非零代碼結束。

每次刪除前一刻，都會重新讀取機器與每個設定檔。這段期間內已掛載、還原或登錄的映像檔會被略過，執行結果會說明原因。如果執行到一半有設定檔變得無法讀取，執行會停止，回報已刪除與保留了哪些項目（JSON 輸出也一樣），並以代碼 1 結束。

在網頁主控台中以及透過 `rdc serve` 執行時，只會讀取一個設定檔。它會列出該設定檔自己封存的映像檔，但一個也不刪除。要刪除它們，請在電腦上用 `rdc` 執行指令。

### 用 `--prune-unknown` 刪除未知映像檔

```bash
rdc machine prune server-1 --prune-unknown --dry-run
rdc machine prune server-1 --prune-unknown
```

在狀態鏡像出現之前建立、且之後未重新掛載過的儲存庫，無論實際是什麼，在 `rdc repo list -m` 中都會顯示為 `unknown`。刪除前請先檢視試執行結果。

用 `rdc repo up` 啟動分叉時，會記錄它是分叉，而 `--prune-unknown` 絕不會刪除已記錄的分叉。只有某個設定檔列出的儲存庫才能以這種方式啟動。原始儲存庫僅受本機電腦能讀取的設定檔保護。如果清單上的某個映像檔屬於另一台電腦上的設定檔，請勿在本機不加 `--dry-run` 就執行此指令：這樣執行可能會刪除該映像檔。

執行時會列出每個映像檔的 GUID、大小和存在時間，以及讀取過的設定檔。其他電腦上的設定檔不在其中，因此清單上可能有那些設定檔正在使用的映像檔。

### 移除推送所保留的內容

```bash
rdc machine prune server-1 --push-bases --dry-run
rdc machine prune server-1 --push-bases
```

推送到另一台機器時，兩台機器上都會保留一份映像檔副本，讓下一次推送只需傳送差異。`--push-bases` 會列出這些副本，且不移除任何其他內容。只有確定屬於這類的副本才會移除：機器或某個設定檔中有該次推送的紀錄。已經有人當作應用程式開啟的副本會保留，執行時無法確定的內容也一律保留。它會先列出可騰出的空間並詢問確認。這些應用程式的下一次推送會完整傳送一次映像檔。AI 以及在網頁主控台中的執行只會取得清單。刪除儲存庫時，它在兩台機器上的副本也會一併刪除，並會說明哪些副本仍留在機器上。之後可用 `--push-bases` 刪除這些副本。

## 清理設定檔中的殘留

`rdc config prune` 只處理本機設定檔，不使用 SSH。它清理三類內容：

1. **憑證快取項目**：其儲存庫、機器或 GUID 已不在設定檔中。
2. **過期的封存儲存庫**：刪除超過 90 天，且設定檔中另有項目具有相同磁碟金鑰者。保存著某個磁碟金鑰唯一副本的項目，無論多舊都會保留，指令會指出其名稱。較新的項目會回報剩餘天數。
3. **懸空參照**：機器綁定的策略已不存在，或策略篩選條件指定的儲存庫已不存在。備份策略 `--include` 清單中的儲存庫，只有在它已被刪除，或經過詢問之後，才會從清單中移除，因為改了名稱的應用程式會因此失去備份。確定它的新名稱時，清單會跟著更新。清單的最後一個名稱一定會保留，因為空白清單代表所有原始儲存庫。

```bash
rdc config prune --dry-run
rdc config prune
rdc config prune --certs-only
rdc config prune --archives-only
rdc config prune --refs-only
```

| 旗標 | 作用 |
|------|--------|
| `--purge-archived` | 刪除所有封存的儲存庫及其磁碟金鑰，不論存在多久。之後這些儲存庫的備份將無法再開啟。指令會逐一列出，標示金鑰的唯一副本，並要求人員輸入紀錄筆數。代理程式會遭拒絕 |
| `--orphan-repos` | 將未放置在任何機器上的儲存庫項目移入封存。每個項目都保留其磁碟金鑰與儲存庫機密。AI 只有在人員核准後才能執行此操作。請先執行 `rdc config reconcile` |
| `--gone-machine-repos` | 封存所屬機器已不在設定檔中的項目。只處理這一類 |

使用中的資源、認證資訊、帳戶區塊與已知主機絕不會被更動。

## 安全注意事項

- **多個設定檔。** 兩個旗標都會讀取這台電腦上的每個設定檔，因此記錄在 `production.json` 中的儲存庫，在針對 `staging.json` 清理時仍會保留。過時的設定檔會失去這層保護。
- **封存項目。** 以 `--archive-config` 移除的儲存庫，可用 `rdc repo admin archive restore <guid>` 還原。90 天後，兩個清理指令都會刪除該項目，但若它保存著自身磁碟金鑰的唯一副本則除外。這類項目只有在人員以 `rdc repo admin archive purge <guid>` 永久刪除時才會移除。
- **映像檔的寬限期。** 除非加上 `--force`，這兩個旗標都會讓封存儲存庫的映像檔在執行刪除的那台機器上保留 7 天。`--grace-days` 優先於 `defaults.pruneGraceDays`，後者又優先於 7。以 `rdc config field set --pointer /defaults/pruneGraceDays --new 14` 設定預設值。它不會縮短那 90 天。當電腦與機器的時鐘不一致時，以較早的時間為準。
- **整台機器與資料儲存區。** 只要裡面有映像檔未在目前的設定檔中指名、那裡仍保留著已刪除的應用程式，或無法列出映像檔，`rdc machine deprovision` 與 `rdc datastore delete` 就會遭拒絕。`--force` 也無法改變這一點。已經不存在或不再回應的機器，請用 `rdc machine remove` 從設定檔中移除，這個指令不會銷毀任何東西。

## 相關內容

- [備份保留期限與儲存空間](/zh-Hant/docs/backup-restore-retention)
- [儲存庫](/zh-Hant/docs/repositories)
- [備份下載](/zh-Hant/docs/backup-download)
