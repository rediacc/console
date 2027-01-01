---
title: "即時遷移規則"
description: "此版本不儲存容器的記憶體：--checkpoint 有什麼作用，以及這對應用程式的影響。"
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: zh-Hant
sourceHash: "a4eab4a6bc4c925a"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# 即時遷移規則

> 此版本不會儲存執行中容器的記憶體，也不會將其還原。每個應用程式都從自己的磁碟啟動。

| 指令 | 效果 |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | 此版本會拒絕。應用程式會從自己的磁碟啟動。 |
| `rdc repo push <repo> --to <machine> --checkpoint` | 此版本會拒絕。應用程式會從自己的磁碟啟動。 |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | 此版本會拒絕。應用程式會從自己的磁碟啟動。 |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | 此版本會拒絕。應用程式會從自己的磁碟啟動。 |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | 此版本會拒絕。應用程式會從自己的磁碟啟動。 |
| `rdc repo up <repo> --skip-checkpoint` | 此版本中沒有作用：應用程式一律從自己的磁碟啟動。 |
| `renet hub start --checkpoint` 與標籤 `rediacc.hub.checkpoint` | 此版本中沒有作用：閒置的容器會被移除，其工作區保留。 |
| 標籤 `rediacc.checkpoint=true` | 此版本中沒有作用：它不儲存任何內容，也不給容器任何額外權限。應用程式啟動時會告知這一點。 |

## 這對應用程式的影響

- **記憶體內容隨停止而消失。** 容器只存在記憶體中的內容，在停止、移動或於另一台機器上啟動後就不存在了，分叉也拿不到。必須保留的內容請存放在磁碟區中。
- **連線也會中斷。** 每一條持續性連線（資料庫連線池、websocket、佇列）都必須能自行重新連線。請使用做得到這一點的函式庫。
- **執行中應用程式的副本**包含的是當下磁碟上的內容，就像斷電之後一樣。若要取得包含全部內容的副本，請先停止應用程式。
- **權限。** 服務本身若需要某項能力（例如 `NET_ADMIN`），就在其 compose 檔案中以 `cap_add` 寫明。可接受哪些能力，請參閱[能力標籤](/zh-Hant/docs/services-privileges#capability-labels)。
- **重新啟動政策**由系統自動管理。請不要更動。
- **位址。** 以服務名稱連到其他服務，而不是 Docker 的 DNS 名稱。

## 先前版本儲存的記憶體

應用程式可能仍保有先前版本儲存的記憶體內容。下次啟動不會使用它：啟動時會將它移開並保留在磁碟區中，應用程式則從自己的磁碟啟動。啟動時會指出刪除它的指令。

## 相關內容

- [Rediacc 規則](/zh-Hant/docs/rules-of-rediacc)
- [備份與還原](/zh-Hant/docs/backup-restore)
- [儲存庫](/zh-Hant/docs/repositories)
- [即時遷移教學](/zh-Hant/docs/tutorial-live-migration)
