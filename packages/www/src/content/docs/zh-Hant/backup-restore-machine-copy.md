---
title: "機器對機器複製"
description: "將儲存庫推送到另一台機器、拉回、列出推送留下的內容，以及在機器之間遷移儲存庫。"
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.3
language: zh-Hant
sourceHash: "19df592b8f855896"
---

# 機器對機器複製

`rdc repo push` 與 `rdc repo pull` 透過 SSH，在設定檔中已有的兩台機器之間複製加密儲存庫。複製本身不經過帳戶伺服器，也不經過雲端儲存空間。兩個指令都需要有效的儲存庫授權，免費授權即可（[各項操作需要什麼](/zh-Hant/docs/subscription-licensing-operations)）。若需要時間點歷史紀錄，請改用[快照](/zh-Hant/docs/backup-restore-snapshots)。

每個指令只作用於一個儲存庫，以參照指定（`name`、`name:tag` 或 `name@machine`）。沒有一次處理所有儲存庫的形式。

## 推送

```bash
rdc repo push my-app --to server-1
```

映像檔以相同的 GUID 複製，因此這是備份或遷移，不是分叉。若需要獨立的副本，請先執行 `rdc repo fork`，再推送分叉。第一次推送會傳送整個映像檔。之後的推送只會依保留的基底映像檔傳送變更的區塊，不需要任何旗標。副本以備份成品的形式落地，並不是執行中的儲存庫。用下列指令將它轉為儲存庫：

```bash
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

| 選項 | 作用 |
|--------|--------|
| `--to <remote>`、`--to-machine <machine>` | 目的地。儲存空間名稱會被拒絕 |
| `--provision <provider>` | 目標不存在時，透過雲端供應商建立 |
| `--checkpoint` | 先建立 CRIU 檢查點，適用於標記 `rediacc.checkpoint=true` 的容器 |
| `--force` | 覆寫現有備份 |
| `--bwlimit <limit>` | 傳輸上限，例如 `10M` |
| `--delta-base <guid>`、`--strategy <auto\|physical\|shared>` | 明確指定基底映像檔或區塊差異策略 |

## 拉取

```bash
rdc repo pull my-app --from server-1 --up
```

1. 如果儲存庫已掛載，請先卸載。除了目錄型儲存庫之外，拉取不會覆寫已掛載的儲存庫。
2. 執行拉取。`--from-machine`、`--force`、`--bwlimit`、`--delta-base` 與 `--strategy` 的用法與推送相同。
3. 傳入 `--up` 可在同一個指令中掛載並部署，或之後執行 `rdc repo up`。

## 查看推送留下的內容

```bash
rdc repo list --machine server-1
```

副本會以自己的名稱列出。如果另有一列只顯示 GUID，那就是保留的基底，讓下一次推送只需傳送增量。`rdc backup list --machine <machine>` 只讀取排程執行的 `hot/` 與 `cold/` 資料夾，因此不會顯示推送的副本。

## 遷移

```bash
rdc repo migrate my-app@server-1 --to server-2
```

遷移分兩階段傳輸：儲存庫執行中先做大量複製，再短暫停止以傳送差異。遷移會移動儲存庫，因此事後會刪除來源映像檔。傳入 `--keep-source` 可保留。推送則不會動到來源。

| 選項 | 作用 |
|--------|--------|
| `--provision <provider>` | 透過 `hetzner` 或 `linode` 等供應商建立目標 |
| `--checkpoint` | 同時移動處理程序的記憶體 |
| `--skip-dns` | 略過更新 DNS 紀錄 |
| `--bwlimit`、`--delta-base`、`--strategy` | 與推送相同 |

## 相關內容

- [備份與還原](/zh-Hant/docs/backup-restore)
- [備份下載](/zh-Hant/docs/backup-download)
- [儲存庫](/zh-Hant/docs/repositories)
