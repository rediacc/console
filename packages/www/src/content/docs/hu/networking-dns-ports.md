---
title: "DNS és portok"
description: "DNS-rekordok létrehozása egy géphez, valamint TCP- és UDP-portok továbbítása levelezéshez, adatbázisokhoz és más, nem HTTP-alapú szolgáltatásokhoz."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.3
language: hu
sourceHash: "0a67d9157e3a0917"
---

# DNS és portok

A HTTP- és HTTPS-forgalom a gépnév (hostname) alapján irányítódik, ezért a DNS-nek a gépre kell mutatnia. A többi protokoll gépenként regisztrált TCP- vagy UDP-belépési pontokat (entrypoint) használ. Ez az oldal mindkettőt leírja.

## DNS-rekordok

Ha a `--cf-dns-token` be van állítva, az `rdc machine infra push` létrehozza a gép rekordjait a Cloudflare-ben, az `rdc repo up` pedig az adattáranként külön helyettesítő (wildcard) rekordot. A meglévő rekordok frissülnek, ha az IP-cím megváltozik.

| Rekord | Létrehozza | Mit szolgál ki |
|---|---|---|
| `server-1.example.com` és `*.server-1.example.com` | `rdc machine infra push` | Egyéni domainek útvonalai |
| `*.marketing.server-1.example.com` | `rdc repo up` | Egy adattár automatikus útvonalai |

Az alapdomain `*.example.com` helyettesítő rekordját, amelyre például a `rediacc.domain=erp` címkéhez van szükség, mindig kézzel kell létrehozni.

Cloudflare nélkül hozza létre ugyanezeket a rekordokat kézzel, A (IPv4) és AAAA (IPv6) rekordként. Minden gép saját rekordokat kap, amelyek a saját IP-címére mutatnak.

```
server-1.example.com                A     203.0.113.50
*.server-1.example.com              A     203.0.113.50
*.server-1.example.com              AAAA  2001:db8::1
*.marketing.server-1.example.com    A     203.0.113.50
*.example.com                       A     203.0.113.50
```

## TCP- és UDP-portok továbbítása

1. Regisztrálja a portokat, majd küldje ki (push) a beállítást:

   ```bash
   rdc machine infra set server-1 --tcp-ports 25,143,465,587,993 --udp-ports 53
   rdc machine infra push server-1
   ```

   Minden portból egy `tcp-<port>` vagy `udp-<port>` nevű belépési pont lesz. A lista minden módosítása után küldje ki újra.

2. Adjon hozzá `traefik.tcp.*` vagy `traefik.udp.*` címkéket:

   ```yaml
   labels:
     - "traefik.enable=true"
     # Sima SMTP: nincs SNI, minden gépnévre illeszkedik
     - "traefik.tcp.routers.mail-smtp.entrypoints=tcp-25"
     - "traefik.tcp.routers.mail-smtp.rule=HostSNI(`*`)"
     - "traefik.tcp.routers.mail-smtp.service=mail-smtp"
     - "traefik.tcp.services.mail-smtp.loadbalancer.server.port=25"
     # IMAPS: TLS-továbbítás, a TLS-t az alkalmazás kezeli
     - "traefik.tcp.routers.mail-imaps.entrypoints=tcp-993"
     - "traefik.tcp.routers.mail-imaps.rule=HostSNI(`mail.example.com`)"
     - "traefik.tcp.routers.mail-imaps.tls.passthrough=true"
     - "traefik.tcp.routers.mail-imaps.service=mail-imaps"
     - "traefik.tcp.services.mail-imaps.loadbalancer.server.port=993"
   ```

A ``HostSNI(`*`)`` bármilyen gépnévre illeszkedik, az SNI-t nem küldő protokollokhoz. A `tls.passthrough=true` a nyers TLS-kapcsolatot visszafejtés nélkül továbbítja.

Egy adatbázis internetre nyitása kockázatos. Inkább tartsa belsőnek, és az alkalmazáson keresztül kapcsolódjon hozzá.

## Előre beállított portok

Ezek a belépési pontok `--tcp-ports` nélkül is léteznek. Az IPv4-es belépési pontokhoz `--public-ipv4`, az IPv6-osakhoz `--public-ipv6` szükséges.

| Port | Használat |
|---|---|
| 80, 443 | HTTP (HTTPS-re irányít át) és HTTPS |
| 3306, 5432, 6379, 27017, 11211 | MySQL/MariaDB, PostgreSQL, Redis, MongoDB, Memcached |
| 5672, 9092 | RabbitMQ, Kafka |
| 53 (UDP) | DNS |
| 10000-10010 | Dinamikus tartomány az automatikus kiosztáshoz |

## Kapcsolódó oldalak

- [Hálózatkezelés](/hu/docs/networking)
- [Útválasztási címkék](/hu/docs/networking-labels)
- [TLS-tanúsítványok](/hu/docs/networking-tls)
