---
title: "離開 Rediacc"
description: "取出每個應用程式及其資料、金鑰與設定檔，改用一般的 Docker 執行。"
category: "Guides"
tags:
  - account
  - migration
subcategory: account
order: 7.4
language: zh-Hant
sourceHash: "631e4f2935303e6f"
---

# 離開 Rediacc

以下步驟將應用程式移到沒有執行 Rediacc 的 Linux 伺服器上。在此期間，應用程式繼續在原本的機器上執行。請在付費方案結束前完成步驟 1 和 2。這些步驟適用於預設本機儲存空間上的 Docker 儲存庫，不適用於 Kubernetes 儲存庫或 Ceph。位於客戶自有儲存貯體中的快照，只有 Rediacc 帳戶仍開啟時才能讀取，因此請先下載。

- 新伺服器需要有 Compose 的 Docker 以及 `cryptsetup`。請用外接硬碟將映像檔帶到該伺服器，或使用 `rsync --sparse` 複製。
- 硬碟需要有容納映像檔的空間，映像檔最大可達儲存庫的完整大小。新伺服器也需要有容納解開後檔案的空間。
- 指令使用標籤 `latest` 與設定檔 `rediacc`。如果使用其他標籤，請將指標與檔名中的 `latest` 換成該標籤。如果使用其他設定檔，請加上 `--config <name>`；其檔案為 `<name>.json`。

## 1. 儲存設定檔與金鑰

```bash
rdc vault disable
rdc config field get --pointer /resources/repositories/my-app/tags/latest/credential --reveal
rdc config field get --pointer /resources/repositories/my-app/tags/latest/secrets --reveal
```

1. `rdc vault disable` 會擷取最新的設定檔並保留在此裝置上。如果設定檔從未存放在[設定檔儲存空間](/zh-Hant/docs/config-storage)，請略過此步。
2. 將 `~/.config/rediacc/rediacc.json` 複製到安全的地方。它以明文保存 SSH 金鑰、每個儲存庫的磁碟金鑰以及儲存的機密。
3. 另外兩個指令會輸出某個儲存庫的磁碟金鑰（即 `credential` 欄位）與其機密。請將兩者存入密碼管理工具。這兩個指令需要互動式終端機。
4. 如果設有主密碼，檔案中的機密會保持加密，上述指令會要求輸入密碼。`rdc config master-password remove` 會將檔案轉為明文。

## 2. 複製應用程式及其資料

只有在複製映像檔期間，應用程式才會停止。

```bash
rdc repo down my-app
rdc backup download my-app@server-1 --to /mnt/usb
rdc repo up my-app
```

請執行上面最後一個指令 `rdc repo up my-app`，重新啟動應用程式。副本是硬碟上的 `server-1/my-app.latest.<time>.img`，之後所做的變更不在其中。最後正式搬移時，請再執行一次前兩個指令，並讓應用程式保持停止。每次執行都會寫入一個獨立的檔案。加上 `--update` 則只傳送差異，新副本會取代舊副本。

若需要較舊的狀態，也請下載代管備份。`rdc backup manifests -o json` 會列出各個 ID，每個都附上所屬的儲存庫和機器：

```bash
export REDIACC_TOKEN=<api-token>
rdc backup manifests my-app -o json
rdc backup download my-app --store --to /mnt/usb --at <snapshot-id>
```

每個快照各自產生一個檔案 `my-app.latest.<snapshot>.img`，因此可以全部放在同一個資料夾。權杖與選項請參閱[備份下載](/zh-Hant/docs/backup-download)。

## 3. 不透過 Rediacc 開啟副本

映像檔是標準的加密 Linux 磁碟。在任何裝有 `cryptsetup` 的 Linux 伺服器上，開啟最新的檔案並輸入步驟 1 取得的磁碟金鑰：

```bash
sudo cryptsetup open /mnt/usb/server-1/my-app.latest.<time>.img my-app
sudo mkdir -p /mnt/my-app /srv/my-app
sudo mount /dev/mapper/my-app /mnt/my-app
sudo cp -a /mnt/my-app/. /srv/my-app/
sudo umount /mnt/my-app
sudo cryptsetup close my-app
```

`cp -a` 會保留檔案擁有者，資料庫需要這一點。以 `--store` 擷取的映像檔直接位於 `--to` 指定的資料夾中，沒有機器資料夾這一層。

## 4. 以一般的 Docker 啟動

請先修改 compose 檔案：

1. 為每個需要能被存取的服務加上 `ports:`。過去這件事由 Rediacc 的代理伺服器處理。
2. 取代 Rediacc 設定的變數，例如 `SERVICE_IP`、`DB_IP` 與其他 `<SERVICE>_IP` 名稱，以及 `REDIACC_*`。連線時使用服務名稱，監聽時使用 `0.0.0.0`。
3. 將每個 `REDIACC_SECRET_<KEY>` 變數，以及 `secrets:` 之下由 Rediacc 提供的每個檔案路徑，改為應用程式自己的 `.env` 或機密檔案。
4. 搬移具名磁碟區（named volume）。其資料位於 `.rediacc/docker/data/volumes/<volume>/_data`。
5. 手動執行 Rediaccfile 中 `up()` 在啟動容器之前所做的事。

```bash
cd /srv/my-app
docker compose config
docker compose up -d
```

啟動前請先閱讀 `docker compose config` 的輸出。它會針對每個未設定的變數發出警告。即使如此，Compose 仍會啟動並使用空值，遺漏的機密也一樣。

服務名稱在容器之間照常運作。接著將網域指向新伺服器，並使用任一種反向代理伺服器提供 HTTPS。

## 方案結束後會發生什麼

| 項目 | 結束後 |
|---|---|
| 執行中的應用程式 | 繼續執行，並可重新啟動。請參閱[各項操作需要什麼](/zh-Hant/docs/subscription-licensing-operations) |
| 授權續期 | 照常進行，不論機器數量多少 |
| 代管備份 | 不再建立新備份。還原與下載在 30 天內仍可使用，之後備份會被刪除。系統會以電子郵件寄送提醒 |
| 客戶自有儲存貯體中的備份 | 檔案仍留在儲存貯體中，但只有開啟中的 Rediacc 帳戶能讀取。請依步驟 2 下載，並加上 `--from <store-id>` |
| 已關閉的帳戶 | 擁有者可在 30 天內恢復帳戶。之後帳戶及其資料（包括設定檔儲存空間）會被刪除 |
