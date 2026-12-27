---
title: "Rediacc 規則"
description: "應用程式在 Rediacc 儲存庫中執行必須遵守的慣例：Rediaccfile、compose、部署與常見錯誤。"
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5
language: zh-Hant
sourceHash: "a83184c2754f2325"
sourceCommit: "0697e6376c4f26dd6381b1118a458326bc421068"
---

# Rediacc 規則

每個儲存庫都在隔離的環境中執行，擁有自己的 Docker 常駐程式、加密磁碟區和專屬的位址範圍。遵循本頁規則的應用程式，不需修改即可在其中運作。網路、儲存空間、即時遷移與安全性另有專頁說明。

## Rediaccfile

- 每個儲存庫都需要一個 `Rediaccfile`，即含有生命週期函式的 bash 指令稿。
- `up()` 啟動服務，`down()` 停止服務。`info()` 為選用，用來回報狀態。
- 這個檔案是以 source 方式載入，因此除了環境變數，也可以使用 shell 變數。

| 變數 | 說明 |
|----------|-------------|
| `REDIACC_WORKING_DIR` | 已掛載儲存庫的根目錄 |
| `REDIACC_NETWORK_ID` | 儲存庫隔離環境的識別碼 |
| `REDIACC_REPOSITORY` | 儲存庫 GUID |
| `{SVCNAME}_IP` | 某個服務的位址，服務名稱以大寫表示 |

最小範例：

```bash
#!/bin/bash

up() {
  renet compose -- up -d
}

down() {
  renet compose -- down
}
```

## Compose

- **使用 `renet compose`，絕不要用 `docker compose`。** 它是機器上 Rediacc 代理程式的指令，會套用網路隔離、主機網路、各服務專屬位址和服務標籤。
- **不要設定 `network_mode`。** 每個服務都強制使用主機網路。
- **不要設定由 `renet compose` 注入的標籤**，例如 `rediacc.service_ip`。需要手動設定的標籤列於[路由標籤](/zh-Hant/docs/networking-labels)。
- **`ports:` 對應會被忽略。** 加上 `rediacc.service_port` 可取得 HTTP 路由（沒有此標籤的服務不會有路由），加上 `rediacc.tcp_ports` 或 `rediacc.udp_ports` 可轉送其他連接埠。
- **不要用單純的 `docker run` 啟動服務。** 這類容器會在機器重新啟動或儲存庫停止時被移除，連同它寫在磁碟區之外的所有內容。由 `up()` 啟動的 Compose 服務會在下次啟動時重新建立。
- **重新啟動政策可以放心使用。** 它們由系統自動管理，停止的容器會被復原。
- **危險的設定會被拒絕。** `privileged: true`、`pid: host`、`ipc: host` 以及掛載系統路徑的主機 bind mount，在 compose 和 Docker API 上都會失敗。

每個容器內，`SERVICE_IP` 是它自己的位址，`REDIACC_NETWORK_ID` 是儲存庫環境的識別碼。

## 部署

| 指令 | 效果 |
|---------|--------|
| `rdc repo up` | 需要時掛載磁碟區，然後執行 `up()` |
| `rdc repo down` | 執行 `down()`；`--unmount` 另外會停止該應用程式的 Docker 並鎖定磁碟區 |
| `rdc repo fork` | 建立擁有自己 GUID 和環境的隔離副本。因為與原儲存庫共用未變更的資料，無論大小都能在數秒內完成 |
| `rdc repo promote <fork>` | 用分叉的資料取代原儲存庫的資料，保留其身分；舊資料保留為備份分叉，對它執行 `promote` 可還原 |

部署之後，`repo up` 和 `repo fork --up` 會印出每個帶有 `rediacc.service_port` 標籤之服務的 URL 格式。路由在幾秒後生效。開發環境中出現的 "Proxy is not running" 警告僅供參考。

將測試過的分叉提升是安全的升級方式：分叉、升級分叉、驗證，然後提升。

## 常見錯誤

| 錯誤 | 正確做法 |
|---------|---------|
| 在 Rediaccfile 中使用 `docker compose` | `renet compose` |
| `privileged: true` | 不需要。服務透過[標籤或 `cap_add`](/zh-Hant/docs/services-privileges#capability-labels) 要求個別的能力（capabilities） |
| 在儲存的設定中使用原始 IP | 使用服務名稱，在每個分叉中都能正確解析 |
| 用 `rdc term connect -c` 繞過失敗的指令 | 用 `rdc feedback report` 回報失敗 |
| 舊版刪除方式留下的殘留物 | `rdc machine prune <machine>` |

## 相關內容

- [網路規則](/zh-Hant/docs/rules-of-rediacc-networking)：位址、路由與儲存空間
- [即時遷移規則](/zh-Hant/docs/rules-of-rediacc-criu)：檢查點與還原
- [安全規則](/zh-Hant/docs/rules-of-rediacc-security)：加密、沙箱與主機政策
- [服務](/zh-Hant/docs/services)
- [遷移指南](/zh-Hant/docs/migration)
