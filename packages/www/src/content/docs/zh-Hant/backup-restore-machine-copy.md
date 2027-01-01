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
sourceHash: "a0edcb303573dd26"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# 機器對機器複製

`rdc repo push` 與 `rdc repo pull` 透過 SSH，在設定檔中已有的兩台機器之間複製加密儲存庫。複製本身不經過帳戶伺服器，也不經過雲端儲存空間。兩個指令都需要有效的儲存庫授權，免費授權即可（[各項操作需要什麼](/zh-Hant/docs/subscription-licensing-operations)）。若需要時間點歷史紀錄，請改用[快照](/zh-Hant/docs/backup-restore-snapshots)。

每個指令只作用於一個儲存庫，以參照指定（`name`、`name:tag` 或 `name@machine`）。沒有一次處理所有儲存庫的形式。

## 在另一台機器上分叉

```bash
rdc repo fork my-app --tag staging --to server-1 --up
```

這個指令會建立一個暫時的分叉，將它傳送到 `server-1`，從第一台機器上移除這個暫時分叉，並在目的地機器上啟動副本。設定檔會將它記錄為 `my-app-server-1:staging`。如果沒有加上 `--up`，副本不會啟動。

- 原本的應用程式會繼續執行，不會有任何變更。
- 應用程式的所有資料都會一併帶過去，包括已儲存的密碼。資源限制也會一併帶過去。
- 如果操作中斷，請再次執行同一個指令。它會從中斷處繼續。

如果 `server-1` 沒有網域，副本就沒有公開位址。若要為它指定一個：

```bash
rdc machine infra set server-1 --base-domain example.com
rdc machine infra push server-1
rdc repo up my-app-server-1:staging
```

## 推送

```bash
rdc repo push my-app --to server-1
```

映像檔以相同的 GUID 複製，因此這是備份或遷移，不是分叉。若需要獨立的副本，請[在另一台機器上建立分叉](#a-fork-on-another-machine)。第一次推送會傳送整個映像檔。之後的推送只會依保留的基底映像檔傳送變更的區塊，不需要任何旗標。副本以備份成品的形式落地，並不是執行中的儲存庫。用下列指令將它轉為儲存庫：

```bash
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

| 選項 | 作用 |
|--------|--------|
| `--to <remote>`、`--to-machine <machine>` | 目的地。儲存空間名稱會被拒絕 |
| `--provision <provider>` | 目標不存在時，透過雲端供應商建立 |
| `--checkpoint` | 此版本不接受。應用程式會從自己的磁碟啟動 |
| `--force` | 覆寫現有備份 |
| `--bwlimit <limit>` | 傳輸上限，例如 `10M` |
| `--delta-base <guid>`、`--strategy <auto\|physical\|shared>` | 明確指定基底映像檔或區塊差異策略 |

## 拉取

```bash
rdc repo pull my-app --from server-1 --up
```

1. 如果儲存庫已掛載，請先卸載。拉取不會取代使用中的儲存庫，目錄型儲存庫也包括在內。
2. 執行拉取。`--from-machine`、`--force`、`--bwlimit`、`--delta-base` 與 `--strategy` 的用法與推送相同。
3. 傳入 `--up` 可在同一個指令中掛載並部署，或之後執行 `rdc repo up`。

## 當目的地的副本可能較新時

只有當目的地的副本是所傳送內容的較早狀態時，推送或拉取才會取代它。每次例行的重新整理都屬於這種情形，不會詢問任何問題。

| 目的地的副本 | 會發生什麼 |
|-----------------------------|--------------|
| 就是先前從這裡傳輸後留在那裡的內容 | 被取代 |
| 之後曾在那裡被使用，或原位置換上了其他內容 | 在傳送任何資料之前就拒絕傳輸，加上 `--force` 也一樣 |
| 沒有任何依據能證明哪一個較舊 | 移到一旁保留，傳輸繼續進行 |

傳輸結果會指出被移到一旁保留的副本，以及它的大小和最後寫入時間。它會一直保留，直到有人將它刪除。`rdc machine health` 會回報它，也會回報遭拒絕的傳輸，並以結束代碼 1 結束，直到有人做出決定。在存放該副本的機器上，下列指令會列出每一個這類副本，以及用來復原或刪除它的指令：

```bash
sudo renet repository put-aside --list
```

更新後的第一次傳輸可能會將某個副本移到一旁保留一次，因為先前的傳輸沒有留下紀錄。每個儲存庫只保留一份這樣的副本。當又出現第二份無法確定的副本時，傳輸會被拒絕。

啟動備援副本就算使用過它，下一次推送到它會被拒絕。若要試用備援副本，請在那裡分叉該副本，再啟動分叉。

寫入是依時間判斷的。如果目錄型儲存庫中的檔案在寫入後又被改回原本完全相同的時間（`rsync --inplace -t` 或 VeraCrypt 容器可能會這樣做），rdc 就看不出這次寫入。

拉取不會事先檢查可用空間。在執行拉取的機器上，最多需要相當於儲存庫大小的空間。如果磁碟滿了，拉取會失敗，已取回的資料會移除，那裡的副本維持原狀。

這項判斷由啟動傳輸的 rdc 做出，因此每台電腦以及每個執行推送的作業都需要目前版本的 rdc。

## 查看推送留下的內容

```bash
rdc repo list --machine server-1
```

副本會以自己的名稱列出。如果另有一列只顯示 GUID，那就是保留的基底，讓下一次推送只需傳送增量。`rdc backup list --machine <machine>` 只讀取排程執行的 `hot/` 與 `cold/` 資料夾，因此不會顯示推送的副本。

## 遷移

```bash
rdc repo migrate my-app@server-1 --to server-2
```

遷移分兩階段傳輸：儲存庫執行中先做大量複製，再短暫停止以傳送差異。遷移會移動儲存庫：事後舊機器上不會再執行任何東西。它的磁碟會在那裡保留至少 7 天，使用 `--keep-source` 時則保留到有人將它刪除為止。請參閱[舊磁碟](/zh-Hant/docs/repositories-migrate#the-old-disk)。推送則不會動到來源。

| 選項 | 作用 |
|--------|--------|
| `--provision <provider>` | 透過 `hetzner` 或 `linode` 等供應商建立目標 |
| `--checkpoint` | 此版本不接受。應用程式會從自己的磁碟啟動 |
| `--skip-dns` | 略過更新 DNS 紀錄 |
| `--bwlimit`、`--delta-base`、`--strategy` | 與推送相同 |

## 相關內容

- [備份與還原](/zh-Hant/docs/backup-restore)
- [備份下載](/zh-Hant/docs/backup-download)
- [儲存庫](/zh-Hant/docs/repositories)
