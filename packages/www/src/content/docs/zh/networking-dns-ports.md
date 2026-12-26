---
title: "DNS 与端口"
description: "为机器创建 DNS 记录，并为邮件、数据库及其他非 HTTP 服务转发 TCP 和 UDP 端口。"
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.3
language: zh
sourceHash: "0a67d9157e3a0917"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# DNS 与端口

HTTP 和 HTTPS 流量按主机名路由，所以 DNS 必须指向机器。其他协议使用按机器注册的 TCP 或 UDP 入口点。本页涵盖这两种情况。

## DNS 记录

配置了 `--cf-dns-token` 之后，`rdc machine infra push` 会在 Cloudflare 中创建机器记录，`rdc repo up` 会创建每个仓库的通配符记录。当 IP 变化时，现有记录会被更新。

| 记录 | 创建者 | 服务对象 |
|---|---|---|
| `server-1.example.com` 和 `*.server-1.example.com` | `rdc machine infra push` | 自定义域名路由 |
| `*.marketing.server-1.example.com` | `rdc repo up` | 某个仓库的自动路由 |

`rediacc.domain=erp` 等标签所需的基础域名通配符 `*.example.com`，始终需要手动创建。

没有 Cloudflare 时，请手动创建同样的记录，类型为 A（IPv4）和 AAAA（IPv6）。每台机器都有自己的记录，指向自己的 IP。

```
server-1.example.com                A     203.0.113.50
*.server-1.example.com              A     203.0.113.50
*.server-1.example.com              AAAA  2001:db8::1
*.marketing.server-1.example.com    A     203.0.113.50
*.example.com                       A     203.0.113.50
```

## 转发 TCP 和 UDP 端口

1. 注册端口，然后推送：

   ```bash
   rdc machine infra set server-1 --tcp-ports 25,143,465,587,993 --udp-ports 53
   rdc machine infra push server-1
   ```

   每个端口都会成为名为 `tcp-<port>` 或 `udp-<port>` 的入口点。每次更改列表之后都要再次推送。

2. 添加 `traefik.tcp.*` 或 `traefik.udp.*` 标签：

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

``HostSNI(`*`)`` 匹配任何主机名，用于不发送 SNI 的协议。`tls.passthrough=true` 会原样转发未解密的 TLS 连接。

把数据库暴露到互联网上存在风险。请优先让它保持在内部，并通过应用连接。

## 预先配置的端口

这些入口点无需 `--tcp-ports` 就已存在。IPv4 入口点需要 `--public-ipv4`，IPv6 入口点需要 `--public-ipv6`。

| 端口 | 用途 |
|---|---|
| 80、443 | HTTP（重定向到 HTTPS）和 HTTPS |
| 3306、5432、6379、27017、11211 | MySQL/MariaDB、PostgreSQL、Redis、MongoDB、Memcached |
| 5672、9092 | RabbitMQ、Kafka |
| 53（UDP） | DNS |
| 10000-10010 | 用于自动分配的动态范围 |

## 相关内容

- [网络](/zh/docs/networking)
- [路由标签](/zh/docs/networking-labels)
- [TLS 证书](/zh/docs/networking-tls)
