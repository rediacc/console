---
title: "監控：儲存空間健康狀態與檔案系統檢查"
description: "閱讀儲存空間健康報告中的配額、共用與可回收空間，並查看每週的資料儲存區完整性檢查。"
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.2
language: zh-Hant
sourceHash: "11b9b44331887555"
---

# 監控：儲存空間健康狀態與檔案系統檢查

儲存庫只為它所持有的資料占用磁碟，分叉與父儲存庫共用未變更的資料。儲存空間健康報告顯示每個儲存庫實際耗用多少儲存池空間，每週的檔案系統檢查（scrub）則偵測無聲的資料損毀。

## 儲存空間健康報告

```bash
rdc machine status server-1 --storage-health
```

| 欄 | 意義 |
|---|---|
| Quota | 儲存庫可成長到的最大大小 |
| Allocated | 儲存庫目前在儲存池中占用的空間 |
| Unique | 僅由此儲存庫擁有的資料 |
| Shared | 與分叉及其他相關儲存庫共用的資料 |
| Reclaimable | 已不再使用的已配置空間；[`rdc repo trim`](/zh-Hant/docs/repositories-storage#reclaim-space-with-trim) 可歸還它。未掛載時顯示 `-` |
| Discards | 儲存庫內釋出的空間是否歸還給儲存池 |
| Divergence | 儲存庫中其獨有部分的比例 |
| Frag | 碎片化分數；僅供參考 |

配額與配置量的差異是刻意設計。配額 20 GB、儲存 6 GB 資料的儲存庫約耗用儲存池 6 GB，因此總配額可以超過儲存池大小。

表格下方的儲存池摘要顯示填充程度，以及備份快照鎖住了多少空間。備份執行期間，其快照持續參照共用資料，因此在該週期結束前，刪除與 trim 釋放的空間會比較少。中斷的備份留下的過時快照會自動移除，也可用 `rdc machine prune` 移除。第二個摘要提供虛擬大小、獨有資料、共用資料與效率。同一父儲存庫有許多分叉時，效率接近 100% 屬正常現象。

掃描需要 5 到 15 秒。

### 關於碎片化

在資料庫與容器工作負載下，Frag 欄的數值偏高，且無法預測 SSD 上的讀取速度。刻意不提供重組指令：重組會使分叉與快照不再共用資料，並可能讓儲存池用量增加。

## 每週檔案系統檢查

每台機器每週對其資料儲存區執行一次完整性檢查，時間為機器時間週日 02:00，加上最多一小時的隨機延遲，以閒置 I/O 優先順序執行。SSD 上每 100 GB 預計約需 8 分鐘。安裝或更新 Rediacc 代理程式時會自動設定排程。

最近一次結果顯示為 `rdc machine status server-1 --system --output json` 中的 `scrub_status`。

| 狀態 | 意義 |
|---|---|
| `ok` | 上次檔案系統檢查未發現錯誤 |
| `never_run` | 檔案系統檢查已排程但尚未執行 |
| `overdue` | 上次檔案系統檢查距今超過 14 天 |
| `errors_found` | 校驗碼不符；請查看 `total_errors` 與 `uncorrectable` |
| `failed` | 檔案系統檢查以錯誤結束 |

無法修正的區塊無法修復，因為單一磁碟的資料儲存區沒有第二份副本。請從最新備份還原受影響的儲存庫（[備份與還原](/zh-Hant/docs/backup-restore)）。

### 立即執行檔案系統檢查

在斷電或磁碟遷移之後：

```bash
rdc term connect server-1 -c "sudo systemctl start rediacc-scrub.service"
```

此指令在檔案系統檢查（scrub）完成時結束，不會印出結果。請在 `scrub_status` 中查看結果。

## 相關內容

- [監控](/zh-Hant/docs/monitoring)
- [儲存庫](/zh-Hant/docs/repositories)
- [限制與配額](/zh-Hant/docs/limits)
