---
title: "DNS a porty"
description: "Vytvorte záznamy DNS pre stroj a presmerujte porty TCP a UDP pre poštu, databázy a iné služby mimo HTTP."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.3
language: sk
sourceHash: "0a67d9157e3a0917"
---

# DNS a porty

Prevádzka HTTP a HTTPS sa smeruje podľa názvu hostiteľa, takže DNS musí ukazovať na stroj. Ostatné protokoly používajú vstupné body TCP alebo UDP registrované na každom stroji. Táto stránka opisuje oboje.

## Záznamy DNS

Keď je nastavený `--cf-dns-token`, vytvorí `rdc machine infra push` záznamy stroja v Cloudflare a `rdc repo up` vytvorí zástupný záznam pre každý repozitár. Pri zmene IP adresy sa existujúce záznamy aktualizujú.

| Záznam | Vytvára | Obsluhuje |
|---|---|---|
| `server-1.example.com` a `*.server-1.example.com` | `rdc machine infra push` | Trasy s vlastnou doménou |
| `*.marketing.server-1.example.com` | `rdc repo up` | Automatické trasy jedného repozitára |

Zástupný záznam základnej domény `*.example.com`, ktorý potrebujú štítky ako `rediacc.domain=erp`, sa vždy vytvára ručne.

Bez Cloudflare vytvorte tie isté záznamy ručne ako A (IPv4) a AAAA (IPv6). Každý stroj dostane vlastné záznamy, ktoré ukazujú na jeho vlastnú IP adresu.

```
server-1.example.com                A     203.0.113.50
*.server-1.example.com              A     203.0.113.50
*.server-1.example.com              AAAA  2001:db8::1
*.marketing.server-1.example.com    A     203.0.113.50
*.example.com                       A     203.0.113.50
```

## Presmerovanie portov TCP a UDP

1. Zaregistrujte porty a potom ich odošlite:

   ```bash
   rdc machine infra set server-1 --tcp-ports 25,143,465,587,993 --udp-ports 53
   rdc machine infra push server-1
   ```

   Z každého portu vznikne vstupný bod s názvom `tcp-<port>` alebo `udp-<port>`. Po každej zmene zoznamu ich odošlite znova.

2. Pridajte štítky `traefik.tcp.*` alebo `traefik.udp.*`:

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

``HostSNI(`*`)`` zodpovedá každému názvu hostiteľa a hodí sa pre protokoly, ktoré neposielajú SNI. `tls.passthrough=true` prepošle surové spojenie TLS bez dešifrovania.

Sprístupniť databázu z internetu je riziko. Radšej ju nechajte internú a pripájajte sa cez aplikáciu.

## Vopred nakonfigurované porty

Tieto vstupné body existujú aj bez `--tcp-ports`. Vstupné body IPv4 potrebujú `--public-ipv4` a vstupné body IPv6 potrebujú `--public-ipv6`.

| Port | Použitie |
|---|---|
| 80, 443 | HTTP (presmeruje na HTTPS) a HTTPS |
| 3306, 5432, 6379, 27017, 11211 | MySQL/MariaDB, PostgreSQL, Redis, MongoDB, Memcached |
| 5672, 9092 | RabbitMQ, Kafka |
| 53 (UDP) | DNS |
| 10000-10010 | Dynamický rozsah na automatické prideľovanie |

## Súvisiace

- [Sieť](/sk/docs/networking)
- [Smerovacie štítky](/sk/docs/networking-labels)
- [Certifikáty TLS](/sk/docs/networking-tls)
