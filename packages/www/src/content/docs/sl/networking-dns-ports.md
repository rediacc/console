---
title: "DNS in vrata"
description: "Ustvarite zapise DNS za stroj in posredujte vrata TCP in UDP za pošto, podatkovne zbirke in druge storitve, ki niso HTTP."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.3
language: sl
sourceHash: "0a67d9157e3a0917"
---

# DNS in vrata

Promet HTTP in HTTPS se usmerja po imenu gostitelja, zato mora DNS kazati na stroj. Drugi protokoli uporabljajo vstopne točke TCP ali UDP, registrirane za vsak stroj. Ta stran opisuje oboje.

## Zapisi DNS

Če je nastavljena možnost `--cf-dns-token`, `rdc machine infra push` ustvari zapise stroja v Cloudflare, `rdc repo up` pa nadomestni zapis za posamezen repozitorij. Obstoječi zapisi se ob spremembi naslova IP posodobijo.

| Zapis | Ustvari ga | Namen |
|---|---|---|
| `server-1.example.com` in `*.server-1.example.com` | `rdc machine infra push` | Poti z lastno domeno |
| `*.marketing.server-1.example.com` | `rdc repo up` | Samodejne poti enega repozitorija |

Nadomestni zapis osnovne domene `*.example.com`, ki ga potrebujejo oznake, kot je `rediacc.domain=erp`, vedno ustvarite ročno.

Brez Cloudflare iste zapise ustvarite ročno kot A (IPv4) in AAAA (IPv6). Vsak stroj dobi svoje zapise, ki kažejo na njegov naslov IP.

```
server-1.example.com                A     203.0.113.50
*.server-1.example.com              A     203.0.113.50
*.server-1.example.com              AAAA  2001:db8::1
*.marketing.server-1.example.com    A     203.0.113.50
*.example.com                       A     203.0.113.50
```

## Posredovanje vrat TCP in UDP

1. Registrirajte vrata in nato uveljavite spremembe:

   ```bash
   rdc machine infra set server-1 --tcp-ports 25,143,465,587,993 --udp-ports 53
   rdc machine infra push server-1
   ```

   Vsaka vrata postanejo vstopna točka z imenom `tcp-<port>` ali `udp-<port>`. Po vsaki spremembi seznama znova zaženite push.

2. Dodajte oznake `traefik.tcp.*` ali `traefik.udp.*`:

   ```yaml
   labels:
     - "traefik.enable=true"
     # Navaden SMTP: brez SNI, ustreza vsakemu gostitelju
     - "traefik.tcp.routers.mail-smtp.entrypoints=tcp-25"
     - "traefik.tcp.routers.mail-smtp.rule=HostSNI(`*`)"
     - "traefik.tcp.routers.mail-smtp.service=mail-smtp"
     - "traefik.tcp.services.mail-smtp.loadbalancer.server.port=25"
     # IMAPS: TLS gre skozi, zaključi ga aplikacija
     - "traefik.tcp.routers.mail-imaps.entrypoints=tcp-993"
     - "traefik.tcp.routers.mail-imaps.rule=HostSNI(`mail.example.com`)"
     - "traefik.tcp.routers.mail-imaps.tls.passthrough=true"
     - "traefik.tcp.routers.mail-imaps.service=mail-imaps"
     - "traefik.tcp.services.mail-imaps.loadbalancer.server.port=993"
   ```

``HostSNI(`*`)`` ustreza vsakemu imenu gostitelja, za protokole, ki ne pošiljajo SNI. `tls.passthrough=true` posreduje surovo povezavo TLS brez dešifriranja.

Izpostavitev podatkovne zbirke internetu je tveganje. Raje jo obdržite interno in se povezujte prek aplikacije.

## Vnaprej nastavljena vrata

Te vstopne točke obstajajo brez `--tcp-ports`. Vstopne točke IPv4 potrebujejo `--public-ipv4`, vstopne točke IPv6 pa `--public-ipv6`.

| Vrata | Uporaba |
|---|---|
| 80, 443 | HTTP (preusmeri na HTTPS) in HTTPS |
| 3306, 5432, 6379, 27017, 11211 | MySQL/MariaDB, PostgreSQL, Redis, MongoDB, Memcached |
| 5672, 9092 | RabbitMQ, Kafka |
| 53 (UDP) | DNS |
| 10000-10010 | Dinamično območje za samodejno dodeljevanje |

## Povezane strani

- [Omrežje](/sl/docs/networking)
- [Oznake za usmerjanje](/sl/docs/networking-labels)
- [Potrdila TLS](/sl/docs/networking-tls)
