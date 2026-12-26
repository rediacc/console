---
title: "伺服器參考：指令"
description: "伺服器上儲存庫、compose、常駐程式、代理伺服器、狀態、檢查點與維護的 rdc 指令，以及少數在伺服器本機執行的指令。"
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3.1
language: zh-Hant
sourceHash: "7cddf6671a5237c9"
---

# 伺服器參考：指令

每項伺服器工作都有對應的 `rdc` 指令，從工作站執行，自動處理認證資訊並判斷目標機器。少數指令在伺服器本機執行，可能在 Rediaccfile 中，或在以 `rdc term connect` 開啟的 root shell 中。任何指令加上 `--help` 可查看所有旗標。操作流程請參閱[伺服器參考](/zh-Hant/docs/server-reference)。

## 儲存庫

| 工作 | 指令 |
|---|---|
| 列出 | `rdc repo list -m server-1` |
| 詳情 | `rdc repo status my-app` |
| 建立 | `rdc repo create my-app -m server-1 --size 2G` |
| 啟動（先掛載，再 `up()`） | `rdc repo up my-app` |
| 停止（`down()`） | `rdc repo down my-app` |
| 分叉（任何大小都能在數秒內完成） | `rdc repo fork my-app --tag {tag}` |
| 執行中擴充容量 | `rdc repo expand my-app --size 4G` |
| 連同所有資料刪除 | `rdc repo delete my-app` |

## Compose 與 Docker

在 Rediaccfile 中，`up()` 和 `down()` 使用 `renet compose`（伺服器上 Rediacc 代理程式的指令）啟動和停止服務：

```bash
renet compose -- up -d
renet compose -- down
```

在工作站上，用 `rdc` 讀取紀錄並在容器中執行指令：

```bash
rdc repo logs my-app -c {container}
rdc repo exec my-app -c {container} -- ps aux
```

請在含有 `docker-compose.yml` 的目錄中執行 compose。

## 狀態

```bash
rdc machine status server-1        # system, repositories, containers and services
rdc repo list -m server-1          # repositories with status and disk usage
rdc repo status my-app             # one repository: mount, daemon, containers, disk
```

## 常駐程式

每個儲存庫有自己的 Docker 常駐程式，隨儲存庫一起啟動和停止：

```bash
rdc repo status my-app             # is the daemon running
rdc repo health my-app             # run the repository's health checks
rdc repo repair my-app             # run its repair steps, then check again
```

## 代理伺服器

```bash
rdc machine infra show server-1    # proxy, DNS and certificate configuration
rdc machine infra push server-1    # apply it to the machine
```

在伺服器上，`sudo renet proxy status`、`sudo renet proxy routes` 和 `sudo renet proxy health` 回報代理伺服器、其路由以及健康狀態。路由來自容器標籤。請參閱[網路](/zh-Hant/docs/networking)。

## 檢查點

檢查點會儲存執行中容器的狀態，讓分叉或還原能從原處繼續。分叉時擷取檢查點：

```bash
rdc repo fork my-app --tag {tag} --checkpoint
```

第一次對分叉執行 `rdc repo up` 時，已儲存的處理程序會繼續執行。記憶體映像檔只有在擷取之後磁碟上沒有任何東西執行過時，才會還原。否則應用程式會從自己的磁碟啟動，rdc 會告知這一點。請參閱[即時遷移規則](/zh-Hant/docs/rules-of-rediacc-criu)。

## 備份

使用 `rdc backup snapshot` 以及 `rdc repo push` 或 `rdc repo pull`。它們會處理認證資訊並判斷目標機器。請參閱[備份與還原](/zh-Hant/docs/backup-restore)。

## 維護

```bash
rdc machine prune server-1 --dry-run   # preview leftover resources
rdc machine prune server-1             # remove them
rdc datastore list server-1            # datastores on the machine
rdc datastore status <datastore>       # one datastore: usage, repositories, snapshots
rdc repo trim -m server-1              # return freed space to the datastore
rdc machine repair server-1            # run the safe fixes for health findings
```

## 檔案系統沙箱

以 `rdc term connect my-app` 或 `rdc vscode connect my-app` 在儲存庫中開啟的 shell 工作階段，只能存取該儲存庫的檔案。此限制由伺服器套用，不需任何設定。

## Hub

`renet hub` 在伺服器上安裝和管理各使用者的環境。請參閱 [Hub](/zh-Hant/docs/hub)。

## 相關內容

- [伺服器參考](/zh-Hant/docs/server-reference)
- [伺服器參考：儲存空間](/zh-Hant/docs/server-reference-storage)
- [CLI 與伺服器代理程式](/zh-Hant/docs/cli-and-server-agent)
