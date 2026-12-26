---
title: "Hub 設定"
description: "使用標籤設定 Hub 環境：路由、容器範本、每位使用者的 Docker、限制、掛鉤、檢查點與暫時模式。"
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: zh-Hant
sourceHash: "9f048aa92252b14f"
---

# Hub 設定

Hub 的所有行為都透過 Hub 服務上的標籤設定。機密應放在 `hub/.env`，絕不可放在標籤中。安裝方式請參閱 [Hub](/zh-Hant/docs/hub)。

## 路由

`rediacc.hub.route.<prefix>=<port>` 將 `<prefix>.<domain>` 對應到使用者容器上的某個連接埠。

```yaml
labels:
  - "rediacc.hub.route.code=8080"      # code.example.com -> :8080
  - "rediacc.hub.route.term=7681"      # term.example.com -> :7681
```

每個前綴還需要一個指向 Hub 連接埠的 Traefik 路由器。

## 容器範本

| 標籤 | 意義 | 預設值 |
|---|---|---|
| `rediacc.hub.image` | 容器映像檔 | `--container-image` 旗標 |
| `rediacc.hub.command` | 啟動指令，相容於 `bash -c` | 無 |
| `rediacc.hub.user` | 容器使用者，建議使用非 root | `vscode` |
| `rediacc.hub.workspace` | 工作區掛載點 | `/workspace` |
| `rediacc.hub.shm_size` | 共用記憶體（位元組） | 1 GB |
| `rediacc.hub.docker` | `per-user` 為每位使用者提供專屬 Docker 常駐程式 | 無 |

指令中可用 `__SERVICE_IP__`（或 `${SERVICE_IP}`）代表容器自身的位址。`__` 形式可避免被 compose 提前展開。

## 每位使用者的 Docker

設定 `rediacc.hub.docker=per-user` 後，每位使用者都有專屬的 `dockerd`，在其容器中以 `/var/run/docker.sock` 提供。使用者可以執行 `docker build` 與 `docker run`，不需要特權容器或 Docker-in-Docker，也看不到其他使用者的容器或映像檔。data-root 會在工作階段之間保留，因此快取的映像檔在閒置檢查點之後仍然存在。

## 限制

| 標籤 | 範例 | 適用對象 |
|---|---|---|
| `rediacc.hub.limits.cpu` | `200%`（2 核心） | 容器與使用者的常駐程式 |
| `rediacc.hub.limits.memory` | `8G` | 容器與使用者的常駐程式 |

## 多個範本

使用者登入時以 `https://code.example.com/_hub/login?template=python` 選擇範本。之後登入時變更範本會重建容器。範本以 `rediacc.hub.templates.<name>.<field>` 定義，欄位為 `image`、`command` 與 `user`。`rediacc.hub.template` 指定預設範本。

```yaml
labels:
  - "rediacc.hub.template=lite"
  - "rediacc.hub.templates.lite.image=ghcr.io/org/devcontainer:lite"
  - "rediacc.hub.templates.lite.command=exec openvscode-server --host __SERVICE_IP__ --port 8080"
  - "rediacc.hub.templates.python.image=python:3.12-slim"
  - "rediacc.hub.templates.python.command=pip install jupyterlab && exec jupyter lab --ip=__SERVICE_IP__ --port=8888"
```

不分層的 `rediacc.hub.image` 與 `rediacc.hub.command` 標籤定義隱含的預設範本。

## 生命週期掛鉤

掛鉤在容器內以容器使用者身分執行。

| 標籤 | 執行時機 |
|---|---|
| `rediacc.hub.hook.on_create` | 容器首次建立之後 |
| `rediacc.hub.hook.checkpoint.pre_dump` | 建立檢查點之前，用來停止無法建立檢查點的處理程序（X server、dbus） |
| `rediacc.hub.hook.checkpoint.post_restore` | 還原之後，用來重新啟動這些處理程序 |

## 檢查點與閒置逾時

以 `--checkpoint` 和非零的 `--idle-timeout` 啟動 Hub。系統隨後會為閒置的容器建立檢查點，並停止該使用者的常駐程式。下次登入時，開啟的檔案、處理程序與終端機工作階段會在數秒內還原。若某位使用者的檢查點連續失敗三次，Hub 會改為停止並重新建立該使用者的容器。`--idle-timeout=0` 讓容器無限期持續執行。

## 暫時模式

`rediacc.hub.mode=ephemeral` 讓每次登入都得到乾淨的環境，適用於展示、教育訓練或 CI。工作區存放在 RAM 中，容器停止時即移除。預設值 `persistent` 會保留工作區。

## 相關內容

- [Hub](/zh-Hant/docs/hub)
- [Hub OAuth](/zh-Hant/docs/hub-oauth)
- [Hub 維運](/zh-Hant/docs/hub-operations)
