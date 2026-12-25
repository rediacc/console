---
title: "備份快照"
description: "區塊儲存快照如何運作、會耗用多少配額，以及它不保證哪些事項。"
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.1
language: zh-Hant
sourceHash: "0d7c86a79b40bf93"
---

# 備份快照

快照是儲存庫在某個時間點的完整加密副本。備份儲存區已經保有的資料絕不會重複上傳。以下各項特性都源自這一點。

## 特性

- **只有變更會產生成本。** 第一次執行會上傳所有寫入過的資料。之後的執行只上傳已變更且儲存區尚未保有的資料。
- **相同的資料只儲存一次。** 各快照共用未變更的資料，儲存庫與它的[分叉](/zh-Hant/docs/tutorial-forking)也是如此。
- **還原不會隨時間變慢。** 每個快照都可直接還原，不需要重播一連串的增量。從未寫入的空間維持空白，因此還原只占用資料實際需要的磁碟空間。
- **每個快照都獨立完整。** 不必保留任何完整備份，損壞的增量也不會使後續快照失效。
- **驗證會以總和檢查碼檢查每一個儲存的片段。** 請參閱[驗證與修復](/zh-Hant/docs/backup-restore-verify)。
- **中斷的執行可以續傳。** 已經送達的資料不會再傳一次。

## 指令

```bash
rdc backup snapshot my-app
rdc backup snapshot my-app --dry-run
rdc backup snapshot my-app --cold
rdc backup snapshot my-app --reseed
```

| 選項 | 效果 |
|--------|--------|
| `--dry-run` | 僅做規劃。仍需要授權與帳戶伺服器 |
| `--cold` | 凍結時停止容器。請參閱[冷快照](/zh-Hant/docs/backup-restore-cold)。不能與 `--dry-run` 併用 |
| `--reseed` | 不信任本機錨點，上傳完整清單。會再次計入配額 |
| `--accept-identity-change` | 在儲存庫的加密身分改變或儲存庫縮小後，以目前的映像檔作為新的基準。排程執行絕不會帶上此選項 |
| `--bwlimit <rate>` | 上傳速度上限，預設不限 |
| `--read-bwlimit <rate>` | 從磁碟讀取映像檔的上限（預設 `50M`，`0` 表示不限） |
| `--parallelism <n>` | 同時上傳的區塊數（預設 4） |
| `--hash-parallelism <n>` | 雜湊工作執行緒數（預設 1，`0` 表示每個 CPU 一個，最多 16） |
| `--cpu-limit <percent>` | CPU 使用上限，1-100（預設 50） |

## 成本

配額按去除重複後實際儲存的不重複位元組計算，因此一個變動緩慢的儲存庫，三十個快照的成本接近一個。`rdc backup usage` 會顯示已儲存位元組與配額的對照。各方案的額度請見[定價頁面](/zh-Hant/pricing)。使用 免費授權的機器沒有代管備份，備份指令會拒絕執行並顯示升級訊息。

## 快照不保證的事項

- **一次只處理一個儲存庫。** 兩個相互依賴的儲存庫不會以協調一致的方式一起擷取。
- **不是連續複寫。** 上一個快照之後的寫入可能遺失。
- **未經 WORM 認證。** 區塊只能建立不能覆寫，機器的存取授權無法刪除，刪除是在伺服器端依保留政策進行。這能阻止遭入侵的機器毀掉自己的備份，但並不是法規遵循認證。

## 相關內容

- [備份與還原](/zh-Hant/docs/backup-restore)
- [備份目的地](/zh-Hant/docs/backup-destinations)
- [備份保留期限與儲存空間](/zh-Hant/docs/backup-restore-retention)
