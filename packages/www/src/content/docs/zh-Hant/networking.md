---
title: "網路"
description: "隔離儲存庫中的服務如何對外連通：核心層網路隔離、反向代理伺服器、自動路由與一個完整部署範例。"
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6
language: zh-Hant
sourceHash: "c501ddc0cf9286f5"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# 網路

每個儲存庫都在自己隔離的 Docker 常駐程式中執行，有自己的私有位址範圍。機器上的反向代理伺服器會依標籤發現執行中的容器，並將網際網路流量導向它們，包括 TLS 與 TCP/UDP 轉送。本頁說明其運作模型與一個完整部署，細節在各子頁面中。

服務如何取得位址以及 `.rediacc.json` 槽位系統，請參閱[服務](/zh-Hant/docs/services-networking)。

## 網路隔離

隔離是自動的，需要 Linux 核心 6.1 以上版本。

- 服務照常繫結到 `0.0.0.0` 或 `127.0.0.1`。每個服務最後仍會位於指派給它的位址上。
- 儲存庫無法連到另一個儲存庫的服務。分叉的處理方式相同：分叉連往父儲存庫位址的連線，會到達分叉自己的服務，因此分叉永遠不會碰到父儲存庫（請參閱[限制](/zh-Hant/docs/limits)）。

## 路由如何運作

每台機器上的 Traefik 反向代理伺服器會在幾秒內發現所有儲存庫中執行的容器，讀取其標籤並套用結果：HTTP/HTTPS 路由、TLS 終止與 TCP/UDP 轉送。

帶有 `rediacc.service_port` 標籤並以 `renet compose` 啟動的容器，不需手動設定代理伺服器即可路由。更新機器上的 Rediacc 代理程式不會中斷流量：代理伺服器會繼續沿用最後已知的設定提供服務，應用程式容器不受影響。

路由由兩層標籤控制：

- **`rediacc.*` 標籤**會自動注入。另外設定 `rediacc.service_port` 的服務會取得自動路由 `{service}.{repo}.{machine}.{baseDomain}`。分叉則取得 `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`。有 Cloudflare 權杖時，它使用父儲存庫的萬用字元憑證。沒有權杖時，每個網址都會取得[自己的憑證](/zh-Hant/docs/networking-tls)。
- **`traefik.*` 標籤**寫在 compose 檔案中，用於自訂網域、TLS 與進入點。

兩層標籤的說明請見[路由標籤](/zh-Hant/docs/networking-labels)。

## 部署網頁應用程式

以下在 `app.example.com` 部署一個啟用 TLS 的應用程式。資料庫沒有 Traefik 標籤，保持僅內部存取。

1. 為機器做一次性設定（[機器建置](/zh-Hant/docs/setup#infrastructure-configuration)）：

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --public-ipv4 203.0.113.50 --base-domain example.com \
     --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

2. 將 `app.example.com` 的 A 紀錄指向機器的公開 IP（[DNS 與連接埠](/zh-Hant/docs/networking-dns-ports)）。
3. 在 `docker-compose.yml` 中為服務加上標籤：

   ```yaml
   services:
     webapp:
       image: myregistry/webapp:latest
       labels:
         - "traefik.enable=true"
         - "traefik.http.routers.webapp.rule=Host(`app.example.com`)"
         - "traefik.http.routers.webapp.entrypoints=websecure,websecure-v6"
         - "traefik.http.routers.webapp.tls.certresolver=letsencrypt"
         - "traefik.http.services.webapp.loadbalancer.server.port=3000"
     postgres:
       image: postgres:17
   ```

4. 從 `up()` 中執行 `renet compose -- up -d` 的 Rediaccfile 啟動儲存庫：

   ```bash
   rdc repo up my-app
   ```

幾秒內路由就會被發現並申請憑證，`https://app.example.com` 隨即上線。

## 疑難排解

機器上的 Rediacc 代理程式會回報代理伺服器的狀態、其路由以及路由的健康狀況。在工作站上執行：

```bash
rdc term connect server-1 -c "sudo renet proxy status"
rdc term connect server-1 -c "sudo renet proxy routes"
rdc term connect server-1 -c "sudo renet proxy health"
```

| 問題 | 原因 | 解決方式 |
|---|---|---|
| 路由中缺少服務 | 容器已停止或缺少標籤 | 檢查儲存庫常駐程式上的容器及其標籤 |
| 未核發憑證 | DNS 未指向該機器，或 Cloudflare 權杖無效 | 確認 DNS 解析與權杖權限 |
| 502 Bad Gateway | 應用程式未在 `loadbalancer.server.port` 上監聽 | 讓連接埠與應用程式一致 |
| TCP 連接埠無法連線 | 連接埠未註冊 | 執行 `rdc machine infra set <machine> --tcp-ports ...`，再執行 `rdc machine infra push` |
| 中繼（STUN/TURN）無法連線 | 位址在啟動時已快取 | DNS 或 IP 變更後重新建立服務 |

## 相關內容

- [路由標籤](/zh-Hant/docs/networking-labels)
- [TLS 憑證](/zh-Hant/docs/networking-tls)
- [DNS 與連接埠](/zh-Hant/docs/networking-dns-ports)
- [服務](/zh-Hant/docs/services)
- [機器建置](/zh-Hant/docs/setup)
