---
title: 備份速查表
description: "rdc 備份、還原、保留、排程與遷移指令的快速參考。"
category: Guides
tags:
  - cli
  - backup
subcategory: cli-tools
order: 3.1
cardGrid: true
language: zh-Hant
sourceHash: "22a622101e3c983b"
---

# 備份速查表

用於快照、還原、保留、排程，以及在機器之間移動儲存庫的指令。快照會送到區塊儲存區（chunk store），需要帳戶伺服器與已授權的儲存庫。任何指令加上 `--help` 即可查看所有選項。一般指令請參閱 [RDC CLI 速查表](/zh-Hant/docs/rdc-cheat-sheet)。

## 快照與還原

| 指令 | 說明 |
|---------|-------------|
| `rdc backup snapshot <repo>` | 上傳快照：先上傳完整清單，再上傳有變更的資料 |
| `rdc backup snapshot <repo> --dry-run` | 回報將會上傳哪些內容 |
| `rdc backup manifests <repo> -o json` | 列出已儲存的快照及其儲存庫和機器 |
| `rdc backup browse <repo>` | 列出儲存庫包含的檔案 |
| `rdc backup verify <repo>` | 比對區塊儲存區以驗證備份 |
| `rdc backup usage` | 已儲存位元組數與配額的比較 |
| `rdc backup restore <repo>@<machine> --as <name> --at <snapshot-id> -m <machine> --up` | 以新名稱還原快照並啟動 |
| `rdc backup snapshots delete <repo> <snapshot-id>` | 刪除一個快照；下一次垃圾回收（garbage collection）時釋放其資料 |

## 保留

| 指令 | 說明 |
|---------|-------------|
| `rdc backup retention <repo>` | 顯示某儲存庫沿革所套用的政策 |
| `rdc backup retention preview <repo>` | 顯示下一次清掃會刪除哪些內容 |
| `rdc backup retention set <repo> --keep-daily 7` | 宣告政策；`--stream <id>` 可限定在單一串流 |
| `rdc backup retention clear <repo>` | 移除政策，因此保留所有快照 |

## 策略與排程

策略將目的地、排程與模式結合在一起。`backup schedule` 會把綁定的策略部署到機器上作為計時器。

| 指令 | 說明 |
|---------|-------------|
| `rdc backup strategy set <name> --destination <name> --cron <expr> --mode <mode> --enable` | 建立或更新策略 |
| `rdc backup strategy list`, `show <name>`, `remove <name>` | 檢視或刪除策略 |
| `rdc backup schedule -m <machine>` | 部署策略；`--dry-run` 可預覽計時器 |
| `rdc backup run [<name>] -m <machine>` | 立即執行策略 |
| `rdc backup status [<name>] -m <machine>` | 計時器狀態、最近的結果，以及備份已停止的儲存庫 |
| `rdc backup cancel [<name>] -m <machine>` | 取消執行中的備份 |

## 在機器之間移動儲存庫

| 指令 | 說明 |
|---------|-------------|
| `rdc repo push <repo> --to <machine>` | 以備份成品的形式複製到另一台機器 |
| `rdc repo pull <repo>@<machine> --from <machine>` | 從另一台機器拉取；`--up` 會啟動它 |
| `rdc repo migrate <repo> --to <machine>` | 移動儲存庫並更新 DNS |
| `--checkpoint` | 用於 push、pull 或 migrate：保留處理程序的記憶體狀態 |
| `--provision <provider>` | 在雲端供應商建立目的地 |
| `--bwlimit <limit>` | 限制傳輸頻寬，例如 `10M` |
| `--skip-dns` | 用於 migrate：不變更 DNS |

推送出去的副本是一個備份成品。請用 `rdc backup restore` 啟動它。

## 相關內容

- [備份與還原](/zh-Hant/docs/backup-restore)
- [備份目的地](/zh-Hant/docs/backup-destinations)
- [RDC CLI 速查表](/zh-Hant/docs/rdc-cheat-sheet)
