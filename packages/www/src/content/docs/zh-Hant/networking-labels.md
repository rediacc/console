---
title: "路由標籤"
description: "使用自動的 rediacc 標籤、自訂網域、Traefik 標籤與中介軟體，將流量路由到容器。"
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.1
language: zh-Hant
sourceHash: "9f0afa574613391c"
---

# 路由標籤

`docker-compose.yml` 中的 Docker 標籤告訴代理伺服器如何將流量路由到容器。`rediacc.*` 標籤會自動注入，`traefik.*` 標籤則為自訂網域、TLS 與中介軟體而手動加入。路由模型請參閱[網路](/zh-Hant/docs/networking)。

## 自動標籤

`renet compose` 會注入這些標籤。這些標籤一律不手動撰寫。

| 標籤 | 意義 |
|---|---|
| `rediacc.service_name` | 服務識別 |
| `rediacc.service_ip` | 指派給服務的位址 |
| `rediacc.network_id` | 儲存庫環境的識別碼 |
| `rediacc.repo_name` | 儲存庫名稱 |
| `rediacc.tcp_ports`、`rediacc.udp_ports` | 服務監聽的連接埠 |

只帶有這些標籤的容器不會取得來自網際網路的路由。資料庫與快取等內部服務應維持這個狀態。若要讓服務取得自動 HTTPS 路由，請加上 `rediacc.service_port` 標籤，並填入其 HTTP 連接埠。

## 用一個標籤設定自訂網域

`rediacc.domain` 不需撰寫 Traefik 規則即可設定網域。不含句點的值是短名稱，會附加機器的基礎網域。含句點的值則原樣使用。

```yaml
labels:
  - "rediacc.domain=cloud"               # cloud.example.com
  - "rediacc.domain=cloud.example.com"   # used as given
```

設定了機器名稱時，服務會取得兩條路由：`cloud.example.com` 與 `cloud.server-1.example.com`。

## Traefik 標籤

`traefik.enable=true` 告訴代理伺服器使用容器自己的規則，而不是自動路由。語法是標準的 [Traefik v3](https://doc.traefik.io/traefik/routing/providers/docker/)。

| 標籤 | 用途 |
|---|---|
| `traefik.http.routers.<name>.rule` | 路由規則，通常是 ``Host(`domain`)`` |
| `traefik.http.routers.<name>.entrypoints` | `websecure`（透過 IPv4 的 HTTPS）與 `websecure-v6`（透過 IPv6 的 HTTPS） |
| `traefik.http.routers.<name>.tls.certresolver` | `letsencrypt`，用於自動憑證 |
| `traefik.http.services.<name>.loadbalancer.server.port` | 應用程式在容器內監聽的連接埠 |

`<name>` 是任意識別名稱，同一條路由的各個標籤須一致。

```yaml
labels:
  - "traefik.enable=true"
  - "traefik.http.routers.myapp.rule=Host(`app.example.com`)"
  - "traefik.http.routers.myapp.entrypoints=websecure,websecure-v6"
  - "traefik.http.routers.myapp.tls.certresolver=letsencrypt"
  - "traefik.http.services.myapp.loadbalancer.server.port=8080"
```

公開的 HTTPS 路由需要先設定機器基礎架構。請參閱 [TLS 憑證](/zh-Hant/docs/networking-tls)與 [DNS 與連接埠](/zh-Hant/docs/networking-dns-ports)。

## 中介軟體

中介軟體會修改請求與回應。用標籤宣告一個，再附加到路由器。

啟用 HSTS：

```yaml
labels:
  - "traefik.http.middlewares.myapp-hsts.headers.stsSeconds=15768000"
  - "traefik.http.middlewares.myapp-hsts.headers.stsIncludeSubdomains=true"
  - "traefik.http.routers.myapp.middlewares=myapp-hsts"
```

允許大型上傳（此處為 512 MB）：

```yaml
labels:
  - "traefik.http.middlewares.myapp-buffering.buffering.maxRequestBodyBytes=536870912"
  - "traefik.http.routers.myapp.middlewares=myapp-buffering"
```

多個中介軟體以逗號串接：`traefik.http.routers.myapp.middlewares=myapp-hsts,myapp-buffering`。其他中介軟體列於 [Traefik 中介軟體參考](https://doc.traefik.io/traefik/middlewares/overview/)。

## 相關內容

- [網路](/zh-Hant/docs/networking)
- [TLS 憑證](/zh-Hant/docs/networking-tls)
- [DNS 與連接埠](/zh-Hant/docs/networking-dns-ports)
