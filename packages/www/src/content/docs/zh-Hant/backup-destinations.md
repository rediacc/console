---
title: "備份目的地"
description: "將每個備份策略送往多個儲存區，從保有最佳快照的儲存區還原，並在每個目的地各看一列狀態。"
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: zh-Hant
sourceHash: "b01b885de3164b32"
---

# 備份目的地

一個備份策略可以寫入多個儲存區。每個目的地都是獨立的復原點，有自己的快照與狀態列，因此某個儲存區故障不會影響其他儲存區。所有儲存區都屬於同一個帳戶。

## 儲存區

每個訂閱都有一個名為 `home` 的儲存區，未指定儲存區的目的地會寫入這裡。另外還可以註冊兩種類型。

- `hosted-r2`：第二個代管區域。註冊時需提供 id 與區域。
- `customer-s3`：S3、RustFS 或任何 S3 相容服務上的儲存貯體。註冊時需提供 id、HTTPS 端點、儲存貯體、簽署區域（預設 `us-east-1`）以及一組存取金鑰。

機器永遠不會持有客戶儲存貯體的金鑰，只會取得單一儲存區的短效 URL。

註冊是帳戶 API 呼叫，不是 `rdc` 指令：`POST /backups/stores` 用於註冊，`GET /backups/stores` 用於列出，`DELETE /backups/stores/<id>` 用於停用。變更需要具備 `backup:manage` 權限範圍的 API 權杖，且須由現任的組織擁有者或管理員建立；列出則需要 `backup:read`。每一項變更都會留下稽核紀錄，任何清單都不會顯示機密。

伺服器在接受儲存區之前會先檢查。不強制驗證總和檢查碼的儲存區會被拒絕；端點必須使用 443 連接埠的 HTTPS，且不得位於內部網路；拒絕刪除的儲存區，註冊時會停用清理功能。重新註冊既有的 id 會輪替其認證資訊。仍被啟用中的目的地指定的儲存區無法停用，`home` 也無法停用。

方案限制儲存區的數量（含 `home`）：免費授權 1 個、Free 方案 2 個、Professional 3 個、Business 5 個、Enterprise 10 個。

## 指定目的地的儲存區

```bash
rdc backup strategy set daily --destination primary
rdc backup strategy set daily --destination offsite --target office-rustfs
```

`--target <storeId>` 必須搭配 `--destination`，預設值為 `home`。同一策略中兩個啟用的目的地不能指定同一個儲存區；指定未註冊的儲存區會被拒絕，並列出已註冊的 id。

每次排程執行會按宣告順序，為每個啟用的目的地各建立一個快照。某個目的地失敗不會略過下一個，整次執行仍會以非零狀態結束。`--replicate-from <storeId>` 會讓目的地成為複本，由帳戶伺服器從另一個儲存區寫入內容，機器不會上傳任何資料到該目的地。

## 從儲存區還原

`backup restore`、`backup browse --at` 與 `backup download --store` 都接受 `--from <storeId>`。

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id>
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id> --from office-rustfs
```

未指定 `--from` 時，帳戶伺服器會為保有該沿革的儲存區排序，最新快照通過最近一次驗證的儲存區排在最前面。指令會從第一個開始，當失敗原因出在儲存區本身時改試下一個：伺服器錯誤、存取授權遭拒或端點沒有回應。快照遺失、過期或損毀在每個儲存區看起來都一樣，因此會直接顯示該錯誤。指定 `--from` 時只會讀取該儲存區。若無法讀取排序結果，則使用 `home`。

## 各目的地的狀態

`rdc backup status` 會為每個目的地印出一列：儲存區、最近一次執行與結果、最新快照、最近一次驗證結果，以及是否啟用清理。最新快照是機器上任一儲存庫的最新快照，因此另有兩欄列出個別儲存庫的名稱：`stopped` 列出自身備份已逾期的儲存庫，`noBackup` 列出沒有自身備份的儲存庫。有備份停止時，指令會以結束代碼 1 結束。缺少備份則不會，因為排程可能是刻意排除某個儲存庫。帳戶無法回報狀態的儲存區顯示為 `-`，是否漏了排程執行，也會逐一檢查每個儲存區。

## 配額與清理

代管儲存區按實際儲存的不重複位元組計入方案配額，可用 `rdc backup usage` 查看。客戶儲存貯體中的位元組不計入，但為它保存的中繼資料與代管儲存區一樣計量。

停用清理的儲存區會保留所有物件。過期的快照不再提供還原，儲存貯體會持續增大，直到以具有刪除權限的金鑰重新註冊同一個 id 為止。

## 相關內容

- [備份與還原](/zh-Hant/docs/backup-restore)
- [備份保留期限與儲存空間](/zh-Hant/docs/backup-restore-retention)
- [排程備份](/zh-Hant/docs/backup-restore-schedules)
