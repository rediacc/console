---
title: "儲存庫的資源限制"
description: "限制儲存庫的記憶體、CPU、磁碟 I/O 與處理程序數量，並為它提供 RAM 磁碟區。"
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: zh-Hant
sourceHash: "80b5e823cf4a4121"
---

# 儲存庫的資源限制

儲存庫預設沒有記憶體、CPU 或 I/O 限制，因此一個忙碌的儲存庫可能搶走主機及其上所有其他儲存庫的資源。限制套用於整個儲存庫：其容器、其 Rediaccfile 的 `up()` 與 `down()`，以及其 RAM 磁碟區。

## 設定限制

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| 旗標 | 意義 |
|---|---|
| `--memory-max` | 記憶體上限（`10G`）。達到上限時，儲存庫中的某個容器會被 OOM 終止，儲存庫以外的任何東西不受影響 |
| `--memory-high` | 低於上限的節流點，超過後會更積極回收記憶體 |
| `--cpu-max` | CPU 上限，以核心數（`4`、`2.5`）或百分比（`250%`）表示 |
| `--io-max` | 磁碟上限：`rbps=`、`wbps=`（每秒位元組數）、`riops=`、`wiops=`（每秒操作數）的任意組合 |
| `--pids-max` | 處理程序上限 |
| `--ram-volume` | RAM 磁碟區的大小（見下文） |
| `--clear-limits` | 移除所有限制與 RAM 磁碟區 |
| `--force` | 允許設定低於儲存庫目前用量的記憶體上限 |

- 值 `max` 可移除單一限制，例如 `--memory-max max` 或 `--io-max wbps=max`。
- 變更直接套用到執行中的儲存庫，不需重新啟動。
- 達到上限時，只有持有最大處理程序的容器會被終止。其他容器與所有其他儲存庫繼續執行。
- `rdc machine status` 顯示相對於上限的記憶體用量、OOM 終止次數與 RAM 磁碟區，並列出每個沒有記憶體上限的儲存庫。

## 誰能變更限制

儲存庫的容器、Rediaccfile 與終端機工作階段既無法讀取也無法變更其限制。變更主儲存庫（Grand repo）限制的 AI 代理程式需要 `REDIACC_ALLOW_GRAND_REPO`，與路徑授予相同。分叉則不需要。

分叉會繼承父儲存庫的限制與 RAM 磁碟區，因此父儲存庫有上限時，分叉執行時也一定有上限。

## RAM 磁碟區

`--ram-volume 8G` 會在儲存庫掛載點內的 `.ram` 提供一個 RAM 磁碟。容器可像繫結任何儲存庫路徑一樣繫結其中的路徑，例如 `./.ram/data:/var/lib/data`。

它占用的記憶體分頁計入記憶體上限，因此上限必須至少比磁碟區大小多 1 GB。`--memory-max 10G --ram-volume 8G` 會被接受，`--memory-max 8G --ram-volume 8G` 會遭拒絕。

| 事件 | 會遺失的內容 |
|---|---|
| `repo down --unmount`、計畫性重新開機 | `down()` 未儲存的內容 |
| 當機、斷電、非計畫性重新開機 | 上一次 `down()` 之後的所有內容 |
| 備份或分叉 | 此磁碟區不屬於映像檔的一部分。分叉的 `up()` 會從父儲存庫最後一次儲存的資料還原 |

磁碟區掛載期間，`up()` 與 `down()` 會收到 `REDIACC_RAM_DIR`。做法是：在 `up()` 中，只有當 `$REDIACC_RAM_DIR/.restored` 不存在時，才將已儲存的資料還原到 `$REDIACC_RAM_DIR`，然後建立該標記。在 `down()` 中，先停止服務，再將資料複製到儲存庫中的儲存目錄。

## 分叉的對外流量

`--egress <policy>` 設定分叉在網路上可連到什麼：`none`、`registry`、`open`，或以逗號分隔的主機清單。`--egress-shells bound|exempt` 選擇終端機與 VS Code shell 是否遵循該政策。

## 相關內容

- [儲存庫](/zh-Hant/docs/repositories)
- [儲存庫的儲存空間與容量](/zh-Hant/docs/repositories-storage)
- [服務](/zh-Hant/docs/services)
