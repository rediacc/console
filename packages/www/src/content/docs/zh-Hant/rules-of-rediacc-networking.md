---
title: "網路規則"
description: "Rediacc 儲存庫內的服務位址、服務名稱、路由、連接埠轉送與儲存空間。"
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5.1
language: zh-Hant
sourceHash: "e0fd6b0ba005acbc"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# 網路規則

每個儲存庫有自己的 Docker 常駐程式與私有位址範圍，每個服務從中取得一個位址。下列規則說明服務如何互相找到對方、流量如何從外部進入，以及資料存放在哪裡。

## 位址與隔離

- **每個服務一個位址。** 服務繫結到 `0.0.0.0` 或 `localhost`，各自仍使用自己的位址。繫結到 `${SERVICE_IP}` 仍然可行，但並非必要。
- **健康檢查**可使用 `localhost` 或 `${SERVICE_IP}`。
- **儲存庫之間不會發生連接埠衝突。**
- **儲存庫無法互相連線。** 連到儲存庫自身範圍以外位址的連線會被封鎖。分叉也一樣受到隔離：它連往父儲存庫位址的連線會到達分叉自己的服務，因此讀取的是自己的資料副本，絕不是父儲存庫的。
- **一般的 `docker run` 沒有網路。** 儲存庫常駐程式停用橋接網路，因此手動啟動的容器沒有網路存取。請使用 `renet compose`，或對一次性容器傳入 `--network host`。

## 服務名稱

服務之間用 compose 服務名稱互連，例如 `db` 或 `redis`。每個名稱在儲存庫內解析到正確位址。Docker 本身的 DNS 名稱在主機網路下無法使用。

請勿將 `${DB_IP}` 或原始位址存入檔案或資料庫。分叉會重新導向父儲存庫的位址，但僅限一代：分叉的分叉仍持有無處可通的位址。名稱則一律能正確解析。

## 路由

compose 服務名稱是路由 URL 的第一部分。

| 儲存庫 | URL |
|------------|-----|
| 原始 | `https://{service}.{repo}.{machine}.{baseDomain}` |
| 分叉 | `https://{service}-fork-{tag}.{repo}.{machine}.{baseDomain}` |

有 Cloudflare 權杖時，分叉使用父儲存庫的萬用字元憑證，不需要新憑證。沒有權杖時，分叉的每個網址都會取得[自己的憑證](/zh-Hant/docs/networking-tls)。自訂網域使用 Traefik 標籤且屬於原始儲存庫，因此不適合分叉。網域與 TLS 設定請參閱[公開流量設定](/zh-Hant/docs/setup-infrastructure)。

用標籤轉送非 HTTP 連接埠：

```yaml
labels:
  - "rediacc.tcp_ports=5432,3306"
  - "rediacc.udp_ports=53"
```

## 儲存空間

- Docker 儲存的所有內容，包括映像檔、具名磁碟區與容器層，都位於加密儲存庫內。它們隨儲存庫一起備份與分叉。
- 為求清楚，建議使用 `${REDIACC_WORKING_DIR}` 底下的 bind mount。具名磁碟區同樣安全。

```yaml
volumes:
  - ${REDIACC_WORKING_DIR}/data:/data
  - pgdata:/var/lib/postgresql/data
```

- 快照涵蓋整個儲存庫，包含 bind mount 的資料。
- 資料儲存區是固定大小的儲存池。`rdc machine status <machine> --system` 會顯示可用空間。若要擴大，請參閱[擴充資料儲存區](/zh-Hant/docs/setup-datastore#grow-a-datastore)。

## 相關內容

- [Rediacc 規則](/zh-Hant/docs/rules-of-rediacc)
- [網路](/zh-Hant/docs/networking)
- [服務](/zh-Hant/docs/services)
