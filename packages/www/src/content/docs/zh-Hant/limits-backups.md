---
title: 備份限制與配額
description: Rediacc 備份的並行、保留期限與儲存配額限制。
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.2
language: zh-Hant
sourceHash: "d244d01bbed443e3"
---

# 備份限制與配額

備份受到並行規則、保留政策以及每個訂閱的儲存配額限制。

## 限制

| 限制 | 數值 |
|---|---|
| 每個儲存庫的快照數 | 除儲存配額外沒有限制。每個快照都能獨立還原 |
| 單一儲存庫同時進行的快照數 | 1。第二次執行會被略過，不會排入佇列。請在之後重新執行 |
| 同時進行的冷快照數 | 每個資料儲存區 1 個。第二個 `rdc backup snapshot --cold` 會立即遭拒絕，且不停止任何東西 |
| 備份頻率 | 沒有最短間隔。以 `rdc backup strategy set <name> --bwlimit "6M"` 限制上傳速度 |
| 跨機器備份 | 支援。目的地需要足夠的資料儲存區空間 |

## 保留期限

使用 `rdc backup retention set` 搭配 `--keep-last`、`--keep-hourly`、`--keep-daily`、`--keep-weekly`、`--keep-monthly`、`--keep-yearly` 或 `--keep-within` 旗標宣告保留期限。保留期限由伺服器端強制執行。用 `rdc backup retention preview` 預覽政策。`rdc backup retention clear` 會移除政策，之後重新套用方案或伺服器的預設值。每種方案對這些值各有上限。

## 儲存配額

快照存入代管的區塊儲存空間（chunk storage），按每個訂閱的**實際儲存的不重複位元組**計量：也就是去除重複後實際保存的資料量。共用資料的快照，以及同一分叉家族中的儲存庫，該資料只計算一次。各方案的配額列於[定價頁面](/zh-Hant/pricing)。個別訂閱可能另有自己的配額，因此請查看實際數字：

```bash
rdc backup usage
```

已註冊（免費）帳戶沒有代管儲存空間，備份到自己的 S3 儲存區。

配額在資料傳輸前檢查。會超出配額的快照在機器要求上傳時即遭拒絕。剛好用滿配額是允許的，多一個位元組就會遭拒絕。仍在上傳中的資料計為已使用。超過配額絕不會刪除任何東西：新的上傳會停止，現有快照保留。

## 訂閱失效時

備份儲存空間變為唯讀。現有快照仍可讀取，新的快照不會上傳。付費方案結束而帳戶轉為 Free 方案時，資料至少保留 **30 天**，然後刪除。訂閱到期但未轉為 Free 方案時，資料保留 **60 天**。暫停本身不會刪除任何資料。訂閱若有退款，刪除作業會暫停。

使用 `rdc repo push` 進行的機器對機器複製不使用此配額。這些副本存放在目的地的資料儲存區，只受該處可用空間限制。

## 相關內容

- [備份目的地](/zh-Hant/docs/backup-destinations)
- [備份與還原](/zh-Hant/docs/backup-restore)
- [限制與配額](/zh-Hant/docs/limits)
