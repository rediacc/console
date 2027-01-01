---
title: "儲存庫的儲存空間與容量"
description: "調整儲存庫大小、用 trim 將釋出的空間歸還儲存池，並讓機器自動完成擴充與 trim。"
category: "Guides"
tags:
  - repositories
  - storage
subcategory: workloads
order: 4.1
language: zh-Hant
sourceHash: "b29fc2faf638eb21"
---

# 儲存庫的儲存空間與容量

儲存庫的大小是上限，而非配置量：儲存庫只為實際寫入的資料使用資料儲存區空間。有三種工具管理它：resize 調整上限、trim 將釋出的區塊歸還儲存池，以及自動完成這兩件事的大小政策。

## 調整大小

```bash
rdc repo expand my-app --size 5G    # online, grow-only, zero downtime
rdc repo resize my-app --size 20G   # offline, grow or shrink
```

`repo expand` 可在儲存庫已掛載時運作，但不能縮小。`repo resize` 需要先卸載儲存庫（`rdc repo down my-app --unmount`）。

## 用 trim 回收空間

在儲存庫內刪除檔案只會為該儲存庫釋出空間。`repo trim` 將這些區塊歸還共用的資料儲存區的儲存池，線上執行、不停機。

```bash
rdc repo trim -m server-1                  # every mounted repository plus the datastore
rdc repo trim my-app                       # one repository
rdc repo trim -m server-1 --report-only    # show reclaimable space, trim nothing
rdc repo trim -m server-1 --docker         # also clear stopped containers, dangling images and build cache
```

- 正在備份中的儲存庫會略過並回報，因為備份仍參照其區塊。
- 第一次 trim 之後立即再執行一次，會回報 0 位元組。這是預期行為。
- `--docker` 永遠不會移除有標籤的映像檔。`--docker-volumes` 也會移除未使用的磁碟區，這會刪除資料，且只能從 CLI 使用。`--docker` 即使在備份期間也會執行。

若要更深入清理儲存庫的 Docker 儲存空間，請使用 `rdc repo prune`（加上 `--apply` 之前只是試執行）。

## 自動大小政策

政策可啟用線上自動擴充與排程 trim。機器每隔幾分鐘套用政策。

```bash
rdc repo policy set -m server-1 --auto-trim true                       # machine-wide default
rdc repo policy set my-app --auto-grow true --max-quota 50G            # per repository
rdc repo policy get my-app                                             # stored and effective policy
```

| 旗標 | 意義 | 預設值 |
|---|---|---|
| `--auto-grow` | 檔案系統超過門檻時線上擴充 | 關閉 |
| `--max-quota` | 自動擴充的上限。使用 `--auto-grow` 時必填：設定它即表示同意超量配置儲存池 | 無 |
| `--grow-threshold` | 觸發擴充的檔案系統使用百分比 | 85 |
| `--grow-step` | 每次擴充量：絕對值（`10G`）或百分比（`20%`） | 20% |
| `--grow-when-free-bytes` | 可用空間低於此大小時也進行擴充 | 關閉 |
| `--auto-trim` | 執行排程 trim | 關閉 |
| `--trim-interval` | 兩次 trim 之間的最少小時數 | 24 |

防護措施：

- 儲存池可用空間低於保留量時，自動擴充會拒絕執行。
- 同一儲存庫的兩次自動擴充之間會等待，且永遠不超過 `--max-quota`。
- 沒有任何東西會自動縮小。降低上限仍需在儲存庫卸載的狀態下手動執行 `repo resize`。
- 個別儲存庫的設定優先於整台機器的預設值，重複執行 `policy set` 只變更傳入的旗標。

同一指令也用於設定[資源限制](/zh-Hant/docs/repositories-limits)。

## 相關內容

- [儲存庫](/zh-Hant/docs/repositories)
- [清理](/zh-Hant/docs/pruning)
- [監控](/zh-Hant/docs/monitoring)
