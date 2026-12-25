---
title: "DNS a porty"
description: "Vytvořte záznamy DNS pro stroj a přesměrujte porty TCP a UDP pro poštu, databáze a další služby mimo HTTP."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.3
language: cs
sourceHash: "0a67d9157e3a0917"
---

# DNS a porty

Provoz HTTP a HTTPS se směruje podle názvu hostitele, takže DNS musí ukazovat na stroj. Ostatní protokoly používají vstupní body (entrypoint) TCP nebo UDP registrované pro každý stroj. Tato stránka popisuje obojí.

## Záznamy DNS

Je-li nastaven `--cf-dns-token`, vytvoří `rdc machine infra push` záznamy stroje v Cloudflare a `rdc repo up` vytvoří zástupný záznam pro každý repozitář. Při změně IP adresy se existující záznamy aktualizují.

| Záznam | Vytváří ho | Obsluhuje |
|---|---|---|
| `server-1.example.com` a `*.server-1.example.com` | `rdc machine infra push` | Trasy vlastních domén |
| `*.marketing.server-1.example.com` | `rdc repo up` | Automatické trasy jednoho repozitáře |

Zástupný záznam základní domény `*.example.com`, který potřebují štítky jako `rediacc.domain=erp`, se vždy vytváří ručně.

Bez Cloudflare vytvořte stejné záznamy ručně jako A (IPv4) a AAAA (IPv6). Každý stroj dostane vlastní záznamy ukazující na jeho IP adresu.

```
server-1.example.com                A     203.0.113.50
*.server-1.example.com              A     203.0.113.50
*.server-1.example.com              AAAA  2001:db8::1
*.marketing.server-1.example.com    A     203.0.113.50
*.example.com                       A     203.0.113.50
```

## Přesměrování portů TCP a UDP

1. Zaregistrujte porty a proveďte push:

   ```bash
   rdc machine infra set server-1 --tcp-ports 25,143,465,587,993 --udp-ports 53
   rdc machine infra push server-1
   ```

   Z každého portu vznikne vstupní bod s názvem `tcp-<port>` nebo `udp-<port>`. Po každé změně seznamu proveďte push znovu.

2. Přidejte štítky `traefik.tcp.*` nebo `traefik.udp.*`:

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

``HostSNI(`*`)`` odpovídá jakémukoli názvu hostitele, pro protokoly, které neposílají SNI. `tls.passthrough=true` přepošle surové spojení TLS bez dešifrování.

Zpřístupnit databázi z internetu je riziko. Raději ji nechte jen pro vnitřní provoz a připojujte se přes aplikaci.

## Předem nastavené porty

Tyto vstupní body existují i bez `--tcp-ports`. Vstupní body IPv4 vyžadují `--public-ipv4` a vstupní body IPv6 vyžadují `--public-ipv6`.

| Port | Použití |
|---|---|
| 80, 443 | HTTP (přesměrovává na HTTPS) a HTTPS |
| 3306, 5432, 6379, 27017, 11211 | MySQL/MariaDB, PostgreSQL, Redis, MongoDB, Memcached |
| 5672, 9092 | RabbitMQ, Kafka |
| 53 (UDP) | DNS |
| 10000-10010 | Dynamický rozsah pro automatické přidělování |

## Související

- [Síť](/cs/docs/networking)
- [Směrovací štítky](/cs/docs/networking-labels)
- [Certifikáty TLS](/cs/docs/networking-tls)
