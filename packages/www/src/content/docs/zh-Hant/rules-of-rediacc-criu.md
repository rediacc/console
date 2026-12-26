---
title: "即時遷移規則"
description: "此版本的 rdc 如何處理 --checkpoint 與 --skip-checkpoint，以及該選項此前需要的條件。"
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: zh-Hant
sourceHash: "9bf150bef905c00f"
---

# 即時遷移規則

> 此版本不接受 `--checkpoint`。應用程式會從自己的磁碟啟動。本頁說明在日後版本中可能恢復的功能。

| 指令 | 效果 |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | 此版本會拒絕。應用程式會從自己的磁碟啟動。 |
| `rdc repo push <repo> --to <machine> --checkpoint` | 此版本會拒絕。應用程式會從自己的磁碟啟動。 |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | 此版本會拒絕。應用程式會從自己的磁碟啟動。 |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | 此版本會拒絕。應用程式會從自己的磁碟啟動。 |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | 此版本會拒絕。應用程式會從自己的磁碟啟動。 |
| `rdc repo up <repo> --skip-checkpoint` | 此版本中沒有作用：應用程式一律從自己的磁碟啟動。 |

## 日後版本

此選項可能在日後版本中恢復。以下是它此前需要的條件。

檢查點與還原（CRIU）會儲存執行中容器的記憶體狀態，讓它們在同一台或另一台機器上從停下的地方繼續。此功能需為每個容器個別啟用，應用程式必須能承受還原所造成的連線重設。

### 用標籤啟用

在每個需要保留處理程序狀態的容器上加上 `rediacc.checkpoint=true`。沒有此標籤的容器（例如資料庫和快取）會從頭啟動，並透過自身機制復原（預寫式日誌或僅附加檔案）。CRIU 由 `rdc machine setup` 安裝。

```yaml
labels:
  - "rediacc.checkpoint=true"
```

不要手動設定 CRIU 所需的能力（capabilities）。`renet compose` 會為加了標籤的容器加入所需的最小權限：少量額外的能力、不套用 AppArmor 限制，以及主機的使用者命名空間。沒有標籤的容器維持較嚴格的預設設定。Docker 的預設 seccomp 設定檔仍然有效。

### 檢查點流程

若有檢查點資料，`repo up` 會自動還原。記憶體映像檔只有在擷取之後磁碟上沒有任何東西執行過時，才會還原。否則應用程式會從自己的磁碟啟動，rdc 會告知這一點。還原會遵循 compose 的 `depends_on`：資料庫先啟動並達到健康狀態，然後才還原加了標籤的應用程式容器。

還原後的處理程序若仍持有父儲存庫的位址，會改為連到分叉自己的服務，因此使用的是分叉的資料，絕不會是父儲存庫的資料。

### 撰寫能在還原後正常運作的應用程式

- **還原後 TCP 連線已失效。** 目前沒有任何受支援的流程能保留已建立的連線，因此每一條持續性連線（資料庫連線池、websocket、佇列）都必須處理 `ECONNRESET` 並重新連線。
- 使用會自動重新連線的連線池函式庫。
- 為函式庫內部拋出的失效 socket 錯誤加上防護，例如在 Node.js 中加入 `uncaughtException` 處理常式。
- 不要更動重新啟動政策。它們由系統自動管理。
- 以服務名稱連到其他服務，而不是 Docker 的 DNS 名稱。

[heartbeat 範本](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat)是一個參考實作。

### 檢查點與還原的限制

檢查點有下列限制：

- **核心。** 兩台機器都需要 Linux 6.1 以上。
- **主機網路。** 使用自訂網路設定的容器無法建立檢查點。
- **記憶體。** 檢查點大小等同處理程序的常駐記憶體。快取 4 GB 的處理程序會產生 4 GB 的檢查點。
- **同一台機器的即時分叉。** 父儲存庫執行中時，可先執行 `rdc repo fork <name> --tag <tag> --checkpoint` 再執行 `rdc repo up`。還原的處理程序會從父儲存庫的位址重新導向到分叉自己的位址，但第一次重複使用還原的 TCP 連線仍會失敗。

## 相關內容

- [Rediacc 規則](/zh-Hant/docs/rules-of-rediacc)
- [備份與還原](/zh-Hant/docs/backup-restore)
- [儲存庫](/zh-Hant/docs/repositories)
- [即時遷移教學](/zh-Hant/docs/tutorial-live-migration)
