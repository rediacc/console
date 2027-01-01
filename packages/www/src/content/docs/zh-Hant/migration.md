---
title: "遷移指南"
description: "將現有專案連同其檔案、Docker 服務與資料庫，移入加密的 Rediacc 儲存庫。"
category: "Guides"
tags:
  - migration
  - repositories
subcategory: data-protection
order: 11
language: zh-Hant
sourceHash: "4501bb7c04b05623"
---

# 遷移指南

無論現有專案位於傳統伺服器或開發機器上，都能透過六個步驟移入加密的儲存庫：建立儲存庫、上傳檔案、修正擁有權、加入 Rediaccfile、調整 compose 檔案，以及啟動服務。前提條件是已安裝 [rdc CLI](/zh-Hant/docs/installation)，以及一台已完成[機器建置](/zh-Hant/docs/setup)的機器。

儲存庫存放應用程式及其資料。來源伺服器的作業系統不會搬移。

## 先檢查應用程式

`rdc repo import-check` 在應用程式目前執行的地方檢查它，並為搬移做準備。它只讀取：不變更來源上的任何東西、不在那裡安裝任何東西，也不執行它列出的任何步驟。

```bash
rdc machine add old-server --ip 192.0.2.10 --user admin
rdc repo import-check -m old-server --to server-1
```

來源是接受設定檔中 SSH 金鑰的 Linux 機器。它不需要執行 `rdc machine setup`。不加 `-m` 時，指令會檢查執行它的這台電腦；`--path <dir>` 則檢查原始碼目錄樹。

報告開頭是每個應用程式一行，附上判定結果：

| 判定 | 意義 |
|---------|---------|
| ready | 儲存庫可以原樣接受該 compose 檔案 |
| needs changes | 完成列出的變更後，儲存庫即可接受 |
| needs a container first | 應用程式在容器外執行，或其原始碼沒有 Dockerfile |
| cannot be moved as it is | 儲存庫拒絕應用程式使用的某項設定，或應用程式只能在 Windows 上執行 |
| unknown | 有些內容無法讀取，報告會說明是什麼 |

判定為 ready 或 needs changes 的應用程式還會附上儲存庫大小、Rediaccfile 草稿，以及依序排列的搬移指令。報告會列出機密的名稱，但絕不顯示其值。最後列出尚未檢查的項目。加上 `-o json`，AI 代理程式可讀取同一份報告。

資料庫在寫入期間不得逐檔複製。列出的步驟會停止應用程式再複製，之後重新啟動。

Windows 機器無法檢查。指令會如實說明，並改為輸出一份檢查清單。加上 `--path`，它會讀取原始碼目錄樹中的 .NET 專案，並指出哪些可以在 Linux 上執行。

## 1. 建立儲存庫

依專案大小加上 Docker 映像檔與容器資料來設定容量。

```bash
rdc repo create my-project -m server-1 --size 20G
```

停止中的儲存庫可用 `rdc repo resize` 擴大，執行中的儲存庫可用 `rdc repo expand`。

## 2. 上傳檔案

在不啟動服務的情況下掛載儲存庫，先預覽傳輸內容，再上傳。

```bash
rdc repo up my-project --no-start
rdc repo sync upload my-project --local ./my-project --dry-run
rdc repo sync upload my-project --local ./my-project
```

之後如果同步必須與本機目錄完全一致，請加上 `--mirror`，它會刪除本機不存在的遠端檔案。請先加 `--dry-run` 執行。更多選項請參閱[工具](/zh-Hant/docs/tools)。

## 3. 修正檔案擁有權

上傳的檔案帶有本機使用者的擁有權。儲存庫中的檔案使用同一個共同擁有者，讓 VS Code、終端機與工具擁有相同的存取權。以下指令會套用此設定：

```bash
rdc repo admin ownership my-project
```

當 Docker 容器存在時，指令會偵測它們可寫入的資料目錄並略過，因為 MariaDB 或 Nextcloud 之類的服務以各自的使用者擁有其檔案。

- 上傳後執行。
- 如果資料目錄應該排除，請在第一次 `repo up` 之後再執行一次。在容器執行過之前，不會排除任何目錄，而容器會在第一次啟動時重建其資料。
- `--uid <uid>` 可為舊有檔案指定不同的擁有者。新儲存庫請保留預設值。

## 4. 加入 Rediaccfile

專案根目錄中的 `Rediaccfile` 定義服務如何啟動與停止。

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

請使用 `renet compose --`（機器上 Rediacc 代理程式的指令），絕不使用 `docker compose` 或 `sudo docker`。這個包裝指令會加上儲存庫所依賴的主機網路、各服務專屬位址與服務探索，直接使用 `docker compose` 會在驗證時遭拒絕。`sudo` 還會丟失 `DOCKER_HOST`，使容器被送到系統的常駐程式。生命週期的細節請參閱[服務](/zh-Hant/docs/services)。

## 5. 調整 compose 檔案

移除 `ports:` 對應與 `network_mode`，並以服務名稱連接各服務。詳細說明與修改前後的範例請參閱[遷移 Compose 檔案](/zh-Hant/docs/migration-compose)。

## 6. 啟動服務

```bash
rdc repo up my-project
rdc machine status server-1 --containers
```

`repo up` 會掛載儲存庫、啟動其 Docker 常駐程式，並執行 Rediaccfile 中的 `up()`。要讓服務在伺服器重新開機後自動啟動，請執行 `rdc repo admin autostart enable my-project`；它會在伺服器上存放一把金鑰，因此任何具有 root 權限的人都能掛載該儲存庫。請參閱[開機自動啟動](/zh-Hant/docs/services-autostart)。

## 資料庫與相依套件

對於帶有資料庫的專案（例如搭配 MariaDB 的 WordPress，或搭配 Redis 的 API），請先上傳檔案，執行 `repo up` 讓容器建立資料目錄，再執行擁有權修正。已經存有資料的資料庫，要在複製檔案前先在來源端停止，或用它自己的傾印工具搬移。上傳時略過 `node_modules`，並在 `up()` 中安裝相依套件。

## 疑難排解

| 症狀 | 解決方法 |
|---------|-----|
| 上傳後出現權限不足（Permission denied） | 執行 `rdc repo admin ownership my-project` |
| 修正擁有權後某個容器無法運作 | 用 `rdc repo down` 停止，刪除該容器的資料目錄，再執行 `rdc repo up`；容器會重建該目錄 |
| 某個容器無法啟動 | 閱讀 `rdc repo logs my-project -c <container>`，確認該服務是透過 `renet compose` 啟動的 |

## 相關內容

- [遷移 Compose 檔案](/zh-Hant/docs/migration-compose)
- [服務](/zh-Hant/docs/services)
- [Rediacc 規則](/zh-Hant/docs/rules-of-rediacc)
- [備份與還原](/zh-Hant/docs/backup-restore)
