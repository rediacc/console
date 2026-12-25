---
title: "DNS 與連接埠"
description: "為機器建立 DNS 紀錄，並為郵件、資料庫與其他非 HTTP 服務轉送 TCP 與 UDP 連接埠。"
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.3
language: zh-Hant
sourceHash: "0a67d9157e3a0917"
---

# DNS 與連接埠

HTTP 與 HTTPS 流量依主機名稱路由，因此 DNS 必須指向機器。其他通訊協定使用每台機器各自註冊的 TCP 或 UDP 進入點。本頁說明兩者。

## DNS 紀錄

設定 `--cf-dns-token` 後，`rdc machine infra push` 會在 Cloudflare 建立機器紀錄，`rdc repo up` 則建立每個儲存庫的萬用字元紀錄。IP 變更時會更新現有紀錄。

| 紀錄 | 建立者 | 用途 |
|---|---|---|
| `server-1.example.com` 與 `*.server-1.example.com` | `rdc machine infra push` | 自訂網域路由 |
| `*.marketing.server-1.example.com` | `rdc repo up` | 單一儲存庫的自動路由 |

基礎網域的萬用字元紀錄 `*.example.com`（`rediacc.domain=erp` 這類標籤需要它）一律手動建立。

沒有 Cloudflare 時，請手動建立相同的紀錄：A（IPv4）與 AAAA（IPv6）。每台機器有自己的紀錄，指向自己的 IP。

```
server-1.example.com                A     203.0.113.50
*.server-1.example.com              A     203.0.113.50
*.server-1.example.com              AAAA  2001:db8::1
*.marketing.server-1.example.com    A     203.0.113.50
*.example.com                       A     203.0.113.50
```

## 轉送 TCP 與 UDP 連接埠

1. 註冊連接埠，然後推送：

   ```bash
   rdc machine infra set server-1 --tcp-ports 25,143,465,587,993 --udp-ports 53
   rdc machine infra push server-1
   ```

   每個連接埠會成為名為 `tcp-<port>` 或 `udp-<port>` 的進入點。清單每次變更後都要再推送一次。

2. 加上 `traefik.tcp.*` 或 `traefik.udp.*` 標籤：

   ```yaml
   labels:
     - "traefik.enable=true"
     # Plain SMTP: no SNI, match any host
     - "traefik.tcp.routers.mail-smtp.entrypoints=tcp-25"
     - "traefik.tcp.routers.mail-smtp.rule=HostSNI(`*`)"
     - "traefik.tcp.routers.mail-smtp.service=mail-smtp"
     - "traefik.tcp.services.mail-smtp.loadbalancer.server.port=25"
     # IMAPS: TLS passthrough, the application terminates TLS
     - "traefik.tcp.routers.mail-imaps.entrypoints=tcp-993"
     - "traefik.tcp.routers.mail-imaps.rule=HostSNI(`mail.example.com`)"
     - "traefik.tcp.routers.mail-imaps.tls.passthrough=true"
     - "traefik.tcp.routers.mail-imaps.service=mail-imaps"
     - "traefik.tcp.services.mail-imaps.loadbalancer.server.port=993"
   ```

``HostSNI(`*`)`` 符合任何主機名稱，適用於不傳送 SNI 的通訊協定。`tls.passthrough=true` 原樣轉送 TLS 連線，不解密。

將資料庫公開到網際網路有風險。建議只開放內部存取，透過應用程式連線。

## 預先設定的連接埠

這些進入點不需 `--tcp-ports` 就存在。IPv4 進入點需要 `--public-ipv4`，IPv6 進入點需要 `--public-ipv6`。

| 連接埠 | 用途 |
|---|---|
| 80, 443 | HTTP（重新導向到 HTTPS）與 HTTPS |
| 3306, 5432, 6379, 27017, 11211 | MySQL/MariaDB、PostgreSQL、Redis、MongoDB、Memcached |
| 5672, 9092 | RabbitMQ、Kafka |
| 53 (UDP) | DNS |
| 10000-10010 | 自動配置用的動態範圍 |

## 相關內容

- [網路](/zh-Hant/docs/networking)
- [路由標籤](/zh-Hant/docs/networking-labels)
- [TLS 憑證](/zh-Hant/docs/networking-tls)
