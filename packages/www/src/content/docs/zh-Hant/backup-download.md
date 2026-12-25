---
title: "備份下載"
description: "將儲存庫的加密映像檔複製到本機目錄或外接硬碟，每個快照保留一個檔案，或在不需要機器的情況下從備份儲存區重建。"
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: zh-Hant
sourceHash: "081d4435f059ca03"
---

# 備份下載

`rdc backup download` 將儲存庫加密映像檔的副本保存在本機目錄或外接硬碟。副本與機器上的密文完全相同，開啟它的磁碟金鑰則留在設定檔中，因此請將設定檔註冊到[設定檔儲存空間](/zh-Hant/docs/config-storage)，以妥善保存磁碟金鑰。沒有磁碟金鑰就無法開啟映像檔。

## 從機器下載

```bash
rdc backup download mail@prod --to /mnt/usb
```

1. 掛載硬碟。`--to` 必須是已存在且可寫入的目錄，指令絕不會建立它。
2. 執行指令。每次執行都會暫時為儲存庫建立快照，用 rsync 傳送差異，並與機器上的快照比對 sha256。
3. 映像檔位於 `<machine>/<name>.<tag>.<time>.img`，旁邊有一個 `.state.json` 檔案。

每次執行都會寫入獨立的檔案，因此先前的副本會保留。若要節省傳輸量與空間，請加上 `--update`：這次執行會以 rsync 差異將最新的舊副本變成新快照，目標位置只需容納一份副本，而不是兩份。之後舊副本即不存在，輸出會列出兩個快照的名稱。`--update <file>` 可指定另一份副本。指令會先檢查可用空間。

實用旗標：`--all -m <machine>` 複製機器上的每個主儲存庫（加上 `--include-forks` 也包含分叉），`--bwlimit <rate>` 限制頻寬（`100Mbps`、`12.5M`），`--checkpoint` 先凍結儲存庫，`--retries <n>` 設定網路失敗後的重試次數（預設 3），`--skip-verify` 略過 sha256 比對，`--skip-space-check` 在可用空間可能不足時只警告而不拒絕。

### 中斷的執行

狀態檔記錄 `status`，在該次執行通過驗證之前一直是 `incomplete`（不可使用）。中斷後請再執行一次相同的指令。只會傳送差異，狀態變為 `complete` 後以結束代碼 0 結束。

### 需求與硬碟

傳輸需要本機有 rsync 3.1.3 以上版本，沒有 SFTP 備援。macOS 請執行 `brew install rsync`，因為內建的 openrsync 無法執行此傳輸。Windows 請安裝含 rsync 的 MSYS2，或使用桌面應用程式。FAT32 無法容納超過 4 GiB 的檔案，這次執行會遭拒絕。exFAT 不支援稀疏檔案時，映像檔會占用完整的表觀大小。

## 從備份儲存區下載

```bash
export REDIACC_TOKEN=<api-token>
rdc backup download mail --store --to /mnt/usb
rdc backup download mail --store --to /mnt/usb --at 2026-10-01T00:00:00Z
```

`--store` 從區塊儲存區重建映像檔，不需要任何機器。它只接受一個儲存庫名稱，且不接受上述任何機器下載旗標，因為從儲存區擷取時會驗證每個區塊，並自行續傳。

- **權杖。** `REDIACC_TOKEN` 需要 `backup:read` 與 `backup:restore` 權限範圍。CLI 登入絕不帶有 `backup:restore`，因此請以組織擁有者或管理員身分，在入口網站的「API 權杖」頁面針對某個團隊建立權杖。
- **快照。** 擷取指定名稱儲存庫的最新快照。分叉有自己的快照，因此請以 `name:tag` 指定。`--at <time|snapshot>` 可指定另一個，`--from <storeId>` 從指定名稱的[儲存區](/zh-Hant/docs/backup-destinations)讀取。
- **指令稿。** 當儲存庫的備份來自兩台機器，而 `rdc` 無法判斷指的是哪一台時，指令稿會被拒絕。只要以 `mail@<machine>` 指定一次機器，同一個指令每晚都能執行。若機器不在設定檔中，拒絕訊息會印出一組代碼，用來代替機器名稱。
- **續傳。** 中斷的擷取會保留部分副本，相同的指令會接續下載。

映像檔寫入 `<dir>/<name>.<tag>.<snapshot>.img`。`<snapshot>` 是快照的 UTC 時間加簡短 ID，因此每個快照都有獨立的檔案，下載絕不會改動其他檔案。在 Linux 以外的系統上，映像檔保持加密，無法在本機開啟，請用 `rdc backup upload` 傳到 Linux 機器。

若要節省傳輸量與空間，`--update <file>` 會將同一目錄中較舊的映像檔變成這次擷取的快照。之後舊映像檔即不存在，輸出會列出兩個快照的名稱。

## 將副本上傳回機器

```bash
rdc backup upload /mnt/usb/prod/mail.latest.20261001T030000Z.img --to prod --as mail-copy --up
```

`rdc backup upload` 將下載的映像檔傳到機器，並註冊為新的儲存庫。傳輸中斷後可續傳，機器會先檢查 sha256，並確認映像檔是有效的加密儲存庫，才會存入機器。映像檔旁的狀態檔提供磁碟金鑰；若該檔案遺失，可用 `--from-repo <name>` 指定持有磁碟金鑰的儲存庫。其他旗標：`--as <name>` 為儲存庫命名，`--datastore <name>` 選擇資料儲存區，`--up` 啟動它，`--bwlimit` 與 `--retries` 與下載相同，`--skip-verify` 略過 sha256 比對。

上傳的映像檔是客戶自己的資料回到自己手中。首次授權絕不會因機器數量而需要等待，即使儲存庫是在數天後才啟動，或是從使用相同設定檔的另一台電腦啟動。如果帳戶不認得映像檔所複製自的儲存庫，該授權會算作新工作，`rdc` 會在傳輸前告知。較舊的 `rdc` 若在首次授權前變更設定檔，會遺失來源資訊，授權便會算作新工作：請先更新所有使用該設定檔的 `rdc`。

## 殘留的傳輸快照

被強制終止的傳輸可能留下快照。`rdc machine prune <machine>` 會移除它（`--dry-run` 先列出）。

## 相關內容

- [備份與還原](/zh-Hant/docs/backup-restore)
- [機器對機器複製](/zh-Hant/docs/backup-restore-machine-copy)
- [清理](/zh-Hant/docs/pruning)
