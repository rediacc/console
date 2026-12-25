---
title: "DNS och portar"
description: "Skapa DNS-poster för en maskin och vidarebefordra TCP- och UDP-portar för e-post, databaser och andra tjänster som inte använder HTTP."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.3
language: sv
sourceHash: "0a67d9157e3a0917"
---

# DNS och portar

HTTP- och HTTPS-trafik dirigeras efter värdnamn, så DNS måste peka på maskinen. Andra protokoll använder TCP- eller UDP-ingångar som registreras per maskin. Den här sidan beskriver båda.

## DNS-poster

När `--cf-dns-token` är konfigurerad skapar `rdc machine infra push` maskinens poster i Cloudflare, och `rdc repo up` skapar jokerposten för varje repository. Befintliga poster uppdateras när IP-adressen ändras.

| Post | Skapas av | Används för |
|---|---|---|
| `server-1.example.com` och `*.server-1.example.com` | `rdc machine infra push` | Rutter med egen domän |
| `*.marketing.server-1.example.com` | `rdc repo up` | Automatiska rutter för ett repository |

Jokerposten för basdomänen `*.example.com`, som behövs för etiketter som `rediacc.domain=erp`, skapas alltid för hand.

Utan Cloudflare skapar du samma poster för hand som A (IPv4) och AAAA (IPv6). Varje maskin får egna poster som pekar på dess egen IP-adress.

```
server-1.example.com                A     203.0.113.50
*.server-1.example.com              A     203.0.113.50
*.server-1.example.com              AAAA  2001:db8::1
*.marketing.server-1.example.com    A     203.0.113.50
*.example.com                       A     203.0.113.50
```

## Vidarebefordra TCP- och UDP-portar

1. Registrera portarna och skicka dem sedan:

   ```bash
   rdc machine infra set server-1 --tcp-ports 25,143,465,587,993 --udp-ports 53
   rdc machine infra push server-1
   ```

   Varje port blir en ingång med namnet `tcp-<port>` eller `udp-<port>`. Skicka igen efter varje ändring av listan.

2. Lägg till etiketter av typen `traefik.tcp.*` eller `traefik.udp.*`:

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

``HostSNI(`*`)`` matchar alla värdnamn, för protokoll som inte skickar SNI. `tls.passthrough=true` skickar den råa TLS-anslutningen vidare utan att dekryptera den.

Att exponera en databas mot internet är en risk. Håll den helst intern och anslut genom applikationen.

## Förkonfigurerade portar

De här ingångarna finns utan `--tcp-ports`. IPv4-ingångar kräver `--public-ipv4` och IPv6-ingångar kräver `--public-ipv6`.

| Port | Användning |
|---|---|
| 80, 443 | HTTP (omdirigerar till HTTPS) och HTTPS |
| 3306, 5432, 6379, 27017, 11211 | MySQL/MariaDB, PostgreSQL, Redis, MongoDB, Memcached |
| 5672, 9092 | RabbitMQ, Kafka |
| 53 (UDP) | DNS |
| 10000-10010 | Dynamiskt intervall för automatisk tilldelning |

## Relaterat

- [Nätverk](/sv/docs/networking)
- [Etiketter för routning](/sv/docs/networking-labels)
- [TLS-certifikat](/sv/docs/networking-tls)
