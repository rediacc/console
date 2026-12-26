---
title: "DNS and Ports"
description: "Create DNS records for a machine and forward TCP and UDP ports for mail, databases and other non-HTTP services."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.3
language: en
---

# DNS and Ports

HTTP and HTTPS traffic is routed by hostname, so DNS must point at the machine. Other protocols use TCP or UDP entrypoints registered per machine. This page covers both.

## DNS records

With `--cf-dns-token` configured, `rdc machine infra push` creates the machine records in Cloudflare, and `rdc repo up` creates the per-repository wildcard. Existing records are updated when the IP changes.

| Record | Created by | Serves |
|---|---|---|
| `server-1.example.com` and `*.server-1.example.com` | `rdc machine infra push` | Custom-domain routes |
| `*.marketing.server-1.example.com` | `rdc repo up` | Automatic routes of one repository |

The base-domain wildcard `*.example.com`, needed by labels such as `rediacc.domain=erp`, is always created by hand.

Without Cloudflare, create the same records manually as A (IPv4) and AAAA (IPv6). Each machine gets its own records pointing at its own IP.

```
server-1.example.com                A     203.0.113.50
*.server-1.example.com              A     203.0.113.50
*.server-1.example.com              AAAA  2001:db8::1
*.marketing.server-1.example.com    A     203.0.113.50
*.example.com                       A     203.0.113.50
```

## Forward TCP and UDP ports

1. Register the ports, then push:

   ```bash
   rdc machine infra set server-1 --tcp-ports 25,143,465,587,993 --udp-ports 53
   rdc machine infra push server-1
   ```

   Each port becomes an entrypoint named `tcp-<port>` or `udp-<port>`. Push again after every change to the list.

2. Add `traefik.tcp.*` or `traefik.udp.*` labels:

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

``HostSNI(`*`)`` matches any hostname, for protocols that send no SNI. `tls.passthrough=true` forwards the raw TLS connection undecrypted.

Exposing a database to the internet is a risk. Prefer keeping it internal and connecting through the application.

## Pre-configured ports

These entrypoints exist without `--tcp-ports`. IPv4 entrypoints need `--public-ipv4` and IPv6 entrypoints need `--public-ipv6`.

| Port | Use |
|---|---|
| 80, 443 | HTTP (redirects to HTTPS) and HTTPS |
| 3306, 5432, 6379, 27017, 11211 | MySQL/MariaDB, PostgreSQL, Redis, MongoDB, Memcached |
| 5672, 9092 | RabbitMQ, Kafka |
| 53 (UDP) | DNS |
| 10000-10010 | Dynamic range for automatic allocation |

## Related

- [Networking](/en/docs/networking)
- [Routing labels](/en/docs/networking-labels)
- [TLS certificates](/en/docs/networking-tls)
