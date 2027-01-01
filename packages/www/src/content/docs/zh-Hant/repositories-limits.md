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
sourceHash: "800e04c1387146a5"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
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

`--egress <policy>` 設定分叉在網路上可連到什麼：`none`、`registry`、`open`，或以逗號分隔的主機清單。除了 `none` 以外的任何政策下，分叉的映像檔都由它自己的 Docker 常駐程式從已知的容器登錄庫下載。`--egress-shells bound|exempt` 選擇終端機與 VS Code shell 是否遵循該政策。

沒有人為其指定政策的分叉使用 `registry`：分叉本身連不到外部的任何地方，只有它的 Docker 常駐程式會下載映像檔。若要讓分叉對外連線，請指明它需要的位址：`rdc repo policy set orders:test --egress api.example.com`。分叉中自行向某個登錄庫發出要求的程式，也需要把該登錄庫的主機列在其中。分叉仍可透過所在機器的名稱伺服器解析名稱，並可憑權杖讀取該機器的指標。`--egress none` 會連名稱解析一併停用。

分叉持有應用程式的真實資料與密碼，因此誰可以開放它的網路很重要：

| 項目 | 在終端機前的人 | AI 代理程式、指令稿 |
|---|---|---|
| 為容器指定單一名稱與單一位址 | 可以 | 可以，最多 16 個，除非有人設定了 `none` |
| 整個網際網路（`open`）或像 `10.0.0.0/8` 這樣的範圍 | 可以 | 不可以 |
| 讓它自己的終端機連上網際網路（`--egress-shells exempt`） | 可以 | 可以 |
| 讓郵件寄送程式、排程與背景工作服務執行（`--workers run`） | 可以 | 不可以 |
| 關閉網路、暫停背景工作服務 | 可以 | 可以 |

代理程式也可以指定真實郵件服務的位址。`rdc repo policy get orders:test` 與 `rdc machine status <machine>` 會顯示是誰在何時指定了哪個位址。

名稱必須是某一台主機的名稱：代理程式指定 `com`、`github.io` 或 `127.1` 會遭拒絕。代理程式給出的一個名稱最多開放 32 個公開位址，並且每隔幾分鐘重新查詢一次。政策是依位址運作的。位於 CDN 等共用前端之後的名稱，也會一併開放那裡的其他網站。

分叉同樣連不到自己所在機器的其他部分：連不到其他儲存庫、路由器，也連不到主機上的郵件伺服器。如果應用程式要呼叫自己的公開名稱，例如位於 `auth-test.example.com` 的登入頁面，就需要將該名稱寫進政策。如果該名稱指向這台機器，且是由代理程式給出的，則只開放 80 和 443 連接埠。位於自有路由器（NAT）之後的機器不知道自己的公開位址，因此在那裡會開放該位址的所有連接埠。如此一來，分叉就能使用這台機器上任何應用程式透過網頁向大眾提供的一切，包括真正的應用程式。

政策涵蓋容器。分叉的終端機有自己的設定：`--egress-shells bound` 是預設值，讓終端機受同一政策約束。當 AI 代理程式在分叉中工作時，請保持此設定。

分叉中的容器使用 `--network host` 或 `none`。在其網路受限期間，其他 Docker 網路會遭拒絕。

## 分叉中的背景工作服務

分叉會暫停寄送郵件、執行排程或處理佇列的服務。`renet compose up` 不會啟動它們，Docker 也會拒絕以任何其他方式啟動它們。如果某個 `up()` 需要其中一項服務，例如使用 `renet compose exec worker`，它會失敗並指出該服務的名稱。單獨的指令仍可在背景工作服務的映像檔中執行，例如資料庫遷移：`renet compose run worker bin/migrate`。服務以兩種方式辨識：

- 它帶有 `rediacc.park` 標籤。
- 它的名稱以完整單字的形式包含下列其中之一：`cron`、`crond`、`cronjob`、`scheduler`、`mailer`、`smtp`、`worker`、`queue`、`webhook`、`celery`、`celerybeat`、`celeryworker`、`beat`、`sidekiq`。單字後面接複數或數字也算，例如 `mail-worker-2` 或 `webhooks`。`mail` 後面接另一個單字也算，例如 `mail-sender`。只是單字的一部分則不算：`micronaut` 會繼續執行。

未被辨識的服務不會被暫停，即使它自己會寄送郵件也一樣。請為它加上標籤 `rediacc.park` 來指明它。反過來說，只是名稱像背景工作服務的服務，例如名為 `queue` 的訊息代理程式，需要加上標籤 `rediacc.park: none` 才會啟動。

`rdc repo policy set orders:test --workers run` 讓這些服務從該分叉下次啟動起在這一個分叉中執行，`--workers held` 則再次暫停它們。分叉的網路仍依其政策運作，因此在 `registry` 下執行的郵件寄送程式仍然連不到任何郵件伺服器。只有在終端機前的人才能下達 `run`。該指令會拒絕 AI 代理程式、指令稿與 `--yes`。

在 Kubernetes 叢集上，下次啟動會恢復 Rediacc 先前停止的 CronJob 與背景工作服務。由他人暫停的 CronJob 會維持暫停，指令會指出它的名稱。分叉的網路政策不涵蓋叢集：`--egress` 對其中的 Pod 沒有作用。

| 分叉發生了什麼 | 它的網路政策與背景工作服務 |
|---|---|
| 再次分叉，或推送到另一台機器 | 新副本從 `registry` 與 `held` 開始 |
| 以 `rdc repo migrate` 遷移 | 兩者隨之遷移。如果遷移不是由人下令的，背景工作服務會維持暫停，開放的網路也不會隨之遷移。如果有人在兩台機器上分別設定了其中一項，則以限制較嚴的設定為準 |
| 被提升 | 該應用程式成為原始的應用程式，並執行其背景工作服務。它的舊資料會變成使用 `registry` 與 `held` 的分叉 |

## 以舊版本建立的分叉

以舊版本建立的分叉還沒有政策，而且可能有人每天都在使用它。機器更新時，每個分叉會檢查一次：

| 檢查當下的分叉 | 會發生什麼 |
|---|---|
| 正在執行 | 維持原狀：網路開放，背景工作服務照常執行 |
| 因當機或重新開機而停止，且設定了自動啟動 | 同上 |
| 處於停止狀態 | 下次啟動時套用 `registry` 與 `held`，啟動時會說明它先前是開放的 |
| 處於停止狀態，且它自己的授權或機器上關於它的紀錄表明它是應用程式 | 不做任何變更，除非其映像檔顯示它是從該應用程式複製的。`rdc` 會指出它的名稱，並在下次於終端機啟動時詢問 |

重新啟動的機器不會檢查任何東西。自行啟動的分叉會照舊執行，直到 `rdc` 再次對那台機器進行作業。

在有人對這類分叉做出決定之前，`rdc machine status` 與 `rdc repo list` 會列出它。請做一次決定：

- `rdc repo policy set orders:test --egress open --workers run` 讓它保持開放。
- `rdc repo policy set orders:test --egress registry --workers held` 將它封閉。

## 分叉還是還原的應用程式

以 `rdc repo fork` 建立的儲存庫可確知是分叉。備份不論變成副本還是應用程式本身，看起來都一樣。副本和分叉一樣以受限狀態啟動，而分叉的備份一律成為副本。對於應用程式的備份，`rdc backup restore` 會先查看該應用程式是否仍在它的機器上：

| 應用程式的狀況 | 在終端機 | 在指令稿中 |
|---|---|---|
| 仍在它的機器上 | 詢問。按 Enter 表示副本 | 副本，如此不會有任何郵件寄送兩次 |
| 已不在該機器上 | 詢問。按 Enter 表示應用程式本身 | 應用程式本身 |
| 位於沒有回應的機器上 | 詢問。按 Enter 表示應用程式本身 | 應用程式本身，並附上警告 |

`--lineage fork` 或 `--lineage original` 可事先指明。當機器沒有回應時，網頁主控台會要求做出這項選擇，AI 代理程式則會遭拒絕。AI 代理程式只能指定 `fork`。應用程式本身啟動時網路開放，且所有背景工作服務都會執行。

先前還原或上傳到現有應用程式某個標籤（例如 `orders:old`）的儲存庫，兩種情形都有可能。在有人說明它是什麼之前，它保留原有的網路與背景工作服務，每次啟動都會印出警告。請說明一次：

- 真正的應用程式使用 `rdc repo policy set orders:old --lineage original`。
- 副本使用 `rdc repo policy set orders:old --lineage fork`。

只有在終端機前的人才能做此說明。該指令會拒絕 AI 代理程式、指令稿與 `--yes`，此時不做任何變更。將它認定為副本，也代表 AI 代理程式可以像對任何其他分叉一樣變更或刪除它，因此指令在執行前會先詢問。

在此之前，人也可以用 `--egress` 限制它的網路。為分叉所做的設定，即使機器遺失了相關紀錄也仍然有效：暫停了背景工作服務的分叉會繼續暫停它們。

`rdc machine status <machine>` 顯示每個分叉的政策、其背景工作服務是否執行，以及是誰在何時指定的。它會列出每個仍在等待答覆的儲存庫。這些規則適用於透過 `rdc` 下達的操作。機器上的 root 使用者不受這些規則約束，因此 root 存取權只應交給有權做此決定的人。

## 相關內容

- [儲存庫](/zh-Hant/docs/repositories)
- [儲存庫的儲存空間與容量](/zh-Hant/docs/repositories-storage)
- [服務](/zh-Hant/docs/services)
