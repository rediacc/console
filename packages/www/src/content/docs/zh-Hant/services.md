---
title: 服務
description: >-
  用 Rediaccfile 部署與管理容器化服務：啟動、停止、批次操作，以及每個服務都遵循的 compose 規則。
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5
language: zh-Hant
sourceHash: "01421373905c026d"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# 服務

服務是儲存庫執行的容器。**Rediaccfile** 是儲存庫內的 Bash 指令稿，定義服務如何啟動與停止，`renet compose`（機器上 Rediacc 代理程式的指令）則在儲存庫自己的 Docker 常駐程式上執行它們。

## Rediaccfile

Rediaccfile 檔名為 `Rediaccfile` 或 `rediaccfile`，位於儲存庫根目錄或第一層子目錄。隱藏目錄會略過。檔案以 source 方式載入，因此其函式共用一個 shell，並看得到匯出的環境。

| 函式 | 執行時機 | 失敗時 |
|---|---|---|
| `up()` | 儲存庫啟動 | 根目錄失敗會停止一切。子目錄失敗會記錄下來，其餘繼續執行 |
| `down()` | 儲存庫停止 | 盡力而為：嘗試每一個 Rediaccfile |
| `health()` | 執行健康檢查 | 結束代碼 `0` 正常、`1` 警告、`2` 錯誤、`75` 仍在暖機 |
| `repair()` | `rdc repo repair` | 修復自身 `health()` 回報的問題 |

每個函式都是選用的。最精簡的檔案：

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

請使用 `renet compose --` 而非 `docker compose`：它會套用主機網路、分配 IP 並加上代理伺服器需要的標籤，一般的 `docker compose` 會被拒絕。請勿使用 `sudo docker`：`sudo` 會丟棄 `DOCKER_HOST`，Rediacc 會封鎖它。

### 順序與配置

`up` 先執行根目錄，再依 A 到 Z 執行子目錄。`down` 依 Z 到 A 執行子目錄，再執行根目錄。彼此獨立的服務群組各自放在子目錄中，各有自己的 Rediaccfile 與 compose 檔案。

### 環境變數

| 變數 | 說明 |
|---|---|
| `REDIACC_WORKING_DIR` | 儲存庫的掛載路徑 |
| `REDIACC_REPOSITORY` | 儲存庫 GUID |
| `REDIACC_NETWORK_ID` | 儲存庫隔離環境的識別碼 |
| `DOCKER_HOST` | 儲存庫自己的 Docker 常駐程式 |
| `{SERVICE}_IP` | 各服務的位址，例如 `POSTGRES_IP` |

健康檢查、修復、逾時與關閉行為請參閱 [Rediaccfile 生命週期](/zh-Hant/docs/services-lifecycle)。

## 啟動與停止

```bash
rdc repo up my-app
rdc repo down my-app
```

`repo up` 會視需要掛載儲存庫、啟動其 Docker 常駐程式、依 compose 檔案產生服務對應表，並執行每個 Rediaccfile 中的 `up()`。輸出會接著列出各服務的代理路由，自訂網域顯示為主要 URL。

| 旗標 | 適用於 | 說明 |
|---|---|---|
| `--no-start` | `up` | 掛載並準備，但不執行 `up()` |
| `--no-wait` | `up` | 容器啟動後即返回。健康檢查在背景完成 |
| `--unmount` | `down` | 同時停止 Docker 常駐程式並卸載儲存庫 |
| `--skip-router-restart` | 兩者 | 不重新整理代理路由 |

`up()` 執行後，每個 HTTP 服務都會被探測到能接受連線為止，讓第一個請求不會遇到代理伺服器 502。探測在 15 秒後放棄，`--no-wait` 會略過探測。

## 批次操作

```bash
rdc repo up --all -m server-1
rdc repo down --all -m server-1
```

`down --all` 也會停止分叉。`up --all` 只有加上 `--include-forks` 時才會啟動分叉，否則會指出每一個被略過的分叉，並附上啟動它的指令。

| 旗標 | 說明 |
|---|---|
| `--include-forks` | 僅限 `up`：一併啟動分叉 |
| `--dry-run` | 顯示將會發生的事 |
| `--parallel` | 僅限 `up`：平行執行操作 |
| `--concurrency <n>` | 僅限 `up`：同時進行的操作上限（預設 3） |

## compose 中的機密

請勿將真實認證資訊放在儲存庫內的 compose 檔案與 `.env` 檔案中，因為分叉會繼承它們。[儲存庫機密](/zh-Hant/docs/repositories-secrets)在部署時注入，不會複製到分叉。

## 相關內容

- [Rediaccfile 生命週期](/zh-Hant/docs/services-lifecycle)：健康檢查、修復、逾時
- [權限與能力](/zh-Hant/docs/services-privileges)
- [服務網路](/zh-Hant/docs/services-networking)
- [開機自動啟動](/zh-Hant/docs/services-autostart)
- [網路](/zh-Hant/docs/networking)與 [CLI 與伺服器代理程式](/zh-Hant/docs/cli-and-server-agent)
