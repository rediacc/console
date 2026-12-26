---
title: "資料儲存區"
description: "為存放加密儲存庫的儲存池設定大小、擴充容量並選擇後端。"
category: "Guides"
tags:
  - getting-started
  - storage
subcategory: setup
order: 3.1
language: zh-Hant
sourceHash: "8b5c69a747065ee2"
---

# 資料儲存區

資料儲存區是機器上存放其加密儲存庫的儲存池。`rdc machine setup` 預設會在伺服器自己的磁碟上建立本機資料儲存區。這個後端適合幾乎所有單機部署，除伺服器外不需要任何其他東西。

## 設定資料儲存區大小

`rdc machine setup` 的 `--datastore-size` 接受可用磁碟的百分比（預設 `95%`），或 `50G`、`1T` 之類的絕對大小。儲存庫的大小在 `repo create` 時另行設定，且可在執行中擴充，因此不需要超額配置。

檢查機器上的可用空間：

```bash
rdc machine status server-1 --system
```

## 擴充資料儲存區

可在執行中調整大小。請使用 `rdc datastore list` 列出的資料儲存區名稱：

```bash
rdc datastore resize ds-server-1 --size 200G
```

資料儲存區中的儲存庫磁碟區需另以 `rdc repo expand`（執行中）或 `rdc repo resize`（停止中）擴充。

## 使用 Ceph 作為共用儲存

需要共用或可橫向擴充的儲存時，請改在外部 Ceph 叢集上建立資料儲存區。資料儲存區位於 Ceph 區塊映像檔（RBD）上，可在機器之間移動，其上的分叉和本機資料儲存區一樣快。

```bash
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image datastore-server1 --size 100G
```

| 選項 | 說明 |
|--------|-------------|
| `--backend <type>` | `local`（位於機器自己的磁碟，留在該機器上）或 `rbd`（Ceph，可在機器之間移動） |
| `--pool <name>` | Ceph 儲存池，預設為 `rbd` |
| `--image <name>` | RBD 映像檔名稱，預設為資料儲存區名稱 |
| `--cluster <name>` | 將資料儲存區綁定到 Kubernetes 叢集；之後它只存放 Kubernetes 儲存庫 |

設定檔只記錄儲存池與映像檔的名稱。Ceph keyring 留在機器上。

## 在指定的資料儲存區上建立儲存庫

```bash
rdc repo create my-app --datastore ds-server-1 --size 10G
```

## 移動或停用資料儲存區

| 工作 | 指令 |
|------|---------|
| 顯示狀態 | `rdc datastore status <datastore>` |
| 連接到另一台機器 | `rdc datastore attach <datastore> --to <machine>` |
| 與所在機器中斷連接 | `rdc datastore detach <datastore>` |
| 分叉資料儲存區 | `rdc datastore fork <datastore> --tag <tag>` |
| 刪除 | `rdc datastore delete <datastore>` |

## 相關內容

- [機器建置](/zh-Hant/docs/setup)：只用三個指令開始使用
- [架構](/zh-Hant/docs/architecture)：兩種後端的比較
- [Kubernetes](/zh-Hant/docs/kubernetes)：叢集與持久性磁碟區
- [儲存庫](/zh-Hant/docs/repositories)：建立與調整儲存庫大小
