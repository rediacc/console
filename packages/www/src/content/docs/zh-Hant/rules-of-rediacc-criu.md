---
title: "即時遷移規則"
description: "為容器加上檢查點與還原的標籤，並撰寫能在還原後正常運作的應用程式。"
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: zh-Hant
sourceHash: "2ad4f41271fe5115"
---

# 即時遷移規則

檢查點與還原（CRIU）會儲存執行中容器的記憶體狀態，讓它們在同一台或另一台機器上從停下的地方繼續。此功能需為每個容器個別啟用，應用程式必須能承受還原所造成的連線重設。

## 用標籤啟用

在每個需要保留處理程序狀態的容器上加上 `rediacc.checkpoint=true`。沒有此標籤的容器（例如資料庫和快取）會從頭啟動，並透過自身機制復原（預寫式日誌或僅附加檔案）。CRIU 由 `rdc machine setup` 安裝。

```yaml
labels:
  - "rediacc.checkpoint=true"
```

不要手動設定 CRIU 所需的能力（capabilities）。`renet compose` 會為加了標籤的容器加入所需的最小權限：少量額外的能力、不套用 AppArmor 限制，以及主機的使用者命名空間。沒有標籤的容器維持較嚴格的預設設定。Docker 的預設 seccomp 設定檔仍然有效。

## 檢查點流程

| 指令 | 效果 |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | 停止前先儲存處理程序狀態。下一次 `repo up` 會還原它。這是同一台機器上的主要流程。 |
| `rdc repo push <repo> --to <machine> --checkpoint` | 擷取加了標籤的容器的記憶體與磁碟狀態，並傳輸磁碟區。在目標端還原。 |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | 將執行中父儲存庫的狀態複製到分叉。分叉的 `repo up` 會還原它，父儲存庫持續執行。 |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | 連同處理程序狀態一起搬移儲存庫。 |
| `rdc repo up <repo> --skip-checkpoint` | 忽略已儲存的狀態，從頭啟動。 |

若有檢查點資料，`repo up` 會自動還原。還原會遵循 compose 的 `depends_on`：資料庫先啟動並達到健康狀態，然後才還原加了標籤的應用程式容器。

還原後的處理程序若仍持有父儲存庫的位址，會改為連到分叉自己的服務，因此使用的是分叉的資料，絕不會是父儲存庫的資料。

## 撰寫能在還原後正常運作的應用程式

- **還原後 TCP 連線已失效。** 目前沒有任何受支援的流程能保留已建立的連線，因此每一條持續性連線（資料庫連線池、websocket、佇列）都必須處理 `ECONNRESET` 並重新連線。
- 使用會自動重新連線的連線池函式庫。
- 為函式庫內部拋出的失效 socket 錯誤加上防護，例如在 Node.js 中加入 `uncaughtException` 處理常式。
- 不要更動重新啟動政策。它們由系統自動管理。
- 以服務名稱連到其他服務，而不是 Docker 的 DNS 名稱。

[heartbeat 範本](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat)是一個參考實作。

## 相關內容

- [Rediacc 規則](/zh-Hant/docs/rules-of-rediacc)
- [備份與還原](/zh-Hant/docs/backup-restore)
- [儲存庫](/zh-Hant/docs/repositories)
- [即時遷移教學](/zh-Hant/docs/tutorial-live-migration)
