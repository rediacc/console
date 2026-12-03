---
title: "DNS ja pordid"
description: "Loo masinale DNS-kirjed ning edasta TCP- ja UDP-portid posti, andmebaaside ja muude mitte-HTTP-teenuste jaoks."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.3
language: et
sourceHash: "0a67d9157e3a0917"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# DNS ja pordid

HTTP- ja HTTPS-liiklus marsruudutatakse hostinime järgi, seega peab DNS osutama masinale. Muud protokollid kasutavad masinapõhiselt registreeritud TCP või UDP sisendpunkte. See leht katab mõlemad.

## DNS-kirjed

Seadistatud `--cf-dns-token` korral loob `rdc machine infra push` masinakirjed Cloudflare'is ja `rdc repo up` loob hoidlapõhise metamärgi. Olemasolevaid kirjeid uuendatakse, kui IP muutub.

| Kirje | Loob | Teenindab |
|---|---|---|
| `server-1.example.com` ja `*.server-1.example.com` | `rdc machine infra push` | Kohandatud domeenide marsruudid |
| `*.marketing.server-1.example.com` | `rdc repo up` | Ühe hoidla automaatsed marsruudid |

Baasdomeeni metamärk `*.example.com`, mida vajavad sellised sildid nagu `rediacc.domain=erp`, luuakse alati käsitsi.

Ilma Cloudflare'ita loo samad kirjed käsitsi kui A (IPv4) ja AAAA (IPv6). Iga masin saab oma kirjed, mis osutavad tema enda IP-le.

```
server-1.example.com                A     203.0.113.50
*.server-1.example.com              A     203.0.113.50
*.server-1.example.com              AAAA  2001:db8::1
*.marketing.server-1.example.com    A     203.0.113.50
*.example.com                       A     203.0.113.50
```

## TCP- ja UDP-portide edastamine

1. Registreeri pordid ja tee seejärel push:

   ```bash
   rdc machine infra set server-1 --tcp-ports 25,143,465,587,993 --udp-ports 53
   rdc machine infra push server-1
   ```

   Iga port muutub sisendpunktiks nimega `tcp-<port>` või `udp-<port>`. Tee push uuesti pärast iga loendi muudatust.

2. Lisa sildid `traefik.tcp.*` või `traefik.udp.*`:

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

``HostSNI(`*`)`` sobib iga hostinimega protokollidele, mis SNI-d ei saada. `tls.passthrough=true` edastab toore TLS-ühenduse dekrüptimata.

Andmebaasi internetti avamine on risk. Eelista hoida see sisemisena ja ühenduda rakenduse kaudu.

## Eelseadistatud pordid

Need sisendpunktid on olemas ilma lipuga `--tcp-ports`. IPv4 sisendpunktid vajavad `--public-ipv4` ja IPv6 sisendpunktid `--public-ipv6`.

| Port | Kasutus |
|---|---|
| 80, 443 | HTTP (suunab HTTPS-ile) ja HTTPS |
| 3306, 5432, 6379, 27017, 11211 | MySQL/MariaDB, PostgreSQL, Redis, MongoDB, Memcached |
| 5672, 9092 | RabbitMQ, Kafka |
| 53 (UDP) | DNS |
| 10000-10010 | Dünaamiline vahemik automaatseks eraldamiseks |

## Seotud

- [Võrgundus](/et/docs/networking)
- [Marsruutimissildid](/et/docs/networking-labels)
- [TLS-sertifikaadid](/et/docs/networking-tls)
