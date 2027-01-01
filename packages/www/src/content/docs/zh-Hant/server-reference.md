---
title: "伺服器參考"
description: "儲存庫檔案在哪裡、哪些背景服務讓儲存庫持續執行，以及 Rediacc 伺服器上的日常工作。"
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3
language: zh-Hant
sourceHash: "8a22892414c7dfef"
---

# 伺服器參考

有些工作需要的不只是日常的 `rdc` 指令。本頁說明 Rediacc 伺服器為此提供什麼：儲存庫檔案在哪裡、什麼讓儲存庫持續執行，以及如何完成常見工作。大部分工作都是在工作站上用 `rdc` 完成。整體設計請參閱[架構](/zh-Hant/docs/architecture)，Rediacc 的兩個組成部分請參閱 [CLI 與伺服器代理程式](/zh-Hant/docs/cli-and-server-agent)。

## 目錄配置

資料儲存區存放機器上的所有儲存庫，預設位於 `/mnt/rediacc`。儲存庫的檔案只有在掛載時才能讀取，以 `rdc term connect my-app` 開啟的 shell 會從其中開始。每個服務都有自己的目錄：

```
{service}/
├── docker-compose.yml
├── Rediaccfile
└── data/
```

Docker 映像檔、磁碟區與容器資料也儲存在儲存庫內部，因此會隨儲存庫一起加密，並隨備份與分叉一起移動。

## Systemd 服務

Rediacc 代理程式以背景服務形式在機器上執行，正常運作時不需要理會。這些服務會：

- 為每個已掛載的儲存庫執行一個隔離的 Docker 常駐程式。
- 讓反向代理伺服器的路由與執行中的容器保持同步。
- 在開機時掛載自動啟動的儲存庫，並每隔幾分鐘重新啟動任何停掉的自動啟動儲存庫。

`rdc machine status server-1` 會顯示這些服務，`rdc machine health server-1` 會回報未在執行的服務。升級後，`rdc machine restart-services server-1` 會將它們切換到新版本。請參閱[自動啟動](/zh-Hant/docs/services-autostart)。

## 常見工作

### 在容器中執行指令

```bash
rdc repo exec my-app -c {container} -i -- bash
```

### 變更設定後重建服務

在工作站上再次執行 `rdc repo up`：

```bash
rdc repo up my-app
```

變更過的容器會重新建立。在儲存庫的 shell 中，從含有 `docker-compose.yml` 的目錄執行 `renet compose -- up -d`，對單一服務有同樣效果。

### 找出哪個常駐程式執行某個容器

```bash
rdc machine status server-1
```

報告會列出每個儲存庫及其容器。`rdc repo status my-app` 可將範圍縮小到單一儲存庫。

### 建立並啟動儲存庫

1. 建立儲存庫。儲存庫預設加密：

   ```bash
   rdc repo create my-app -m server-1 --size 2G
   ```

2. 在儲存庫中加入 `docker-compose.yml` 與 `Rediaccfile`。
3. 啟動它：

   ```bash
   rdc repo up my-app
   ```

## 使用技巧

- 請從存放 `docker-compose.yml` 的目錄執行 compose。
- 部署後絕不要變更 `.rediacc.json` 中某個服務的位址槽位。
- 不時執行 `rdc machine prune server-1 --dry-run`，找出殘留的資源。
- 進行有風險的變更前，先建立備份快照（`rdc backup snapshot`）。
- 遺失儲存庫的密碼就等於遺失其資料。

## 相關內容

- [伺服器參考：指令](/zh-Hant/docs/server-reference-commands)
- [伺服器參考：儲存空間](/zh-Hant/docs/server-reference-storage)
- [網路](/zh-Hant/docs/networking)
- [Hub](/zh-Hant/docs/hub)
