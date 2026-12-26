---
title: "DNS en poorten"
description: "Maak DNS-records aan voor een machine en stuur TCP- en UDP-poorten door voor mail, databases en andere diensten die geen HTTP gebruiken."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.3
language: nl
sourceHash: "0a67d9157e3a0917"
---

# DNS en poorten

HTTP- en HTTPS-verkeer wordt op hostnaam gerouteerd, dus DNS moet naar de machine wijzen. Andere protocollen gebruiken TCP- of UDP-entrypoints die per machine worden geregistreerd. Deze pagina behandelt beide.

## DNS-records

Als `--cf-dns-token` is ingesteld, maakt `rdc machine infra push` de records van de machine aan in Cloudflare, en maakt `rdc repo up` de wildcard per repository aan. Bestaande records worden bijgewerkt wanneer het IP-adres verandert.

| Record | Aangemaakt door | Bedient |
|---|---|---|
| `server-1.example.com` en `*.server-1.example.com` | `rdc machine infra push` | Routes met een eigen domein |
| `*.marketing.server-1.example.com` | `rdc repo up` | Automatische routes van één repository |

De wildcard op het basisdomein, `*.example.com`, die nodig is voor labels zoals `rediacc.domain=erp`, maakt u altijd handmatig aan.

Zonder Cloudflare maakt u dezelfde records handmatig aan als A (IPv4) en AAAA (IPv6). Elke machine krijgt eigen records die naar haar eigen IP-adres wijzen.

```
server-1.example.com                A     203.0.113.50
*.server-1.example.com              A     203.0.113.50
*.server-1.example.com              AAAA  2001:db8::1
*.marketing.server-1.example.com    A     203.0.113.50
*.example.com                       A     203.0.113.50
```

## TCP- en UDP-poorten doorsturen

1. Registreer de poorten en push daarna:

   ```bash
   rdc machine infra set server-1 --tcp-ports 25,143,465,587,993 --udp-ports 53
   rdc machine infra push server-1
   ```

   Elke poort wordt een entrypoint met de naam `tcp-<port>` of `udp-<port>`. Push opnieuw na elke wijziging van de lijst.

2. Voeg de labels `traefik.tcp.*` of `traefik.udp.*` toe:

   ```yaml
   labels:
     - "traefik.enable=true"
     # Gewone SMTP: geen SNI, elke host matchen
     - "traefik.tcp.routers.mail-smtp.entrypoints=tcp-25"
     - "traefik.tcp.routers.mail-smtp.rule=HostSNI(`*`)"
     - "traefik.tcp.routers.mail-smtp.service=mail-smtp"
     - "traefik.tcp.services.mail-smtp.loadbalancer.server.port=25"
     # IMAPS: TLS-passthrough, de applicatie beëindigt TLS
     - "traefik.tcp.routers.mail-imaps.entrypoints=tcp-993"
     - "traefik.tcp.routers.mail-imaps.rule=HostSNI(`mail.example.com`)"
     - "traefik.tcp.routers.mail-imaps.tls.passthrough=true"
     - "traefik.tcp.routers.mail-imaps.service=mail-imaps"
     - "traefik.tcp.services.mail-imaps.loadbalancer.server.port=993"
   ```

``HostSNI(`*`)`` matcht elke hostnaam, voor protocollen die geen SNI sturen. `tls.passthrough=true` stuurt de ruwe TLS-verbinding zonder ontsleuteling door.

Een database openstellen voor het internet is een risico. Houd de database liever intern en maak verbinding via de applicatie.

## Vooraf ingestelde poorten

Deze entrypoints bestaan ook zonder `--tcp-ports`. Voor IPv4-entrypoints is `--public-ipv4` nodig en voor IPv6-entrypoints `--public-ipv6`.

| Poort | Gebruik |
|---|---|
| 80, 443 | HTTP (leidt door naar HTTPS) en HTTPS |
| 3306, 5432, 6379, 27017, 11211 | MySQL/MariaDB, PostgreSQL, Redis, MongoDB, Memcached |
| 5672, 9092 | RabbitMQ, Kafka |
| 53 (UDP) | DNS |
| 10000-10010 | Dynamisch bereik voor automatische toewijzing |

## Gerelateerd

- [Netwerken](/nl/docs/networking)
- [Routeringslabels](/nl/docs/networking-labels)
- [TLS-certificaten](/nl/docs/networking-tls)
