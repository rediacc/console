---
title: "DNS un porti"
description: "Izveidojiet ierīces DNS ierakstus un pārsūtiet TCP un UDP portus pastam, datubāzēm un citiem pakalpojumiem, kas neizmanto HTTP."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.3
language: lv
sourceHash: "0a67d9157e3a0917"
---

# DNS un porti

HTTP un HTTPS datplūsma tiek maršrutēta pēc resursdatora nosaukuma, tāpēc DNS jānorāda uz ierīci. Citi protokoli izmanto TCP vai UDP ieejas punktus, kas reģistrēti katrai ierīcei. Šajā lapā ir aprakstīti abi.

## DNS ieraksti

Ja ir konfigurēts `--cf-dns-token`, `rdc machine infra push` izveido ierīces ierakstus Cloudflare, un `rdc repo up` izveido katra repozitorija aizstājējzīmes ierakstu. Kad mainās IP adrese, esošie ieraksti tiek atjaunināti.

| Ieraksts | Kas izveido | Ko apkalpo |
|---|---|---|
| `server-1.example.com` un `*.server-1.example.com` | `rdc machine infra push` | Pielāgotu domēnu maršrutus |
| `*.marketing.server-1.example.com` | `rdc repo up` | Viena repozitorija automātiskos maršrutus |

Bāzes domēna aizstājējzīmes ierakstu `*.example.com`, kas vajadzīgs tādām etiķetēm kā `rediacc.domain=erp`, vienmēr izveido ar roku.

Bez Cloudflare izveidojiet tos pašus ierakstus manuāli kā A (IPv4) un AAAA (IPv6). Katrai ierīcei ir savi ieraksti, kas norāda uz tās IP adresi.

```
server-1.example.com                A     203.0.113.50
*.server-1.example.com              A     203.0.113.50
*.server-1.example.com              AAAA  2001:db8::1
*.marketing.server-1.example.com    A     203.0.113.50
*.example.com                       A     203.0.113.50
```

## TCP un UDP portu pārsūtīšana

1. Reģistrējiet portus un pēc tam nosūtiet konfigurāciju:

   ```bash
   rdc machine infra set server-1 --tcp-ports 25,143,465,587,993 --udp-ports 53
   rdc machine infra push server-1
   ```

   Katrs ports kļūst par ieejas punktu ar nosaukumu `tcp-<port>` vai `udp-<port>`. Pēc katras saraksta izmaiņas nosūtiet vēlreiz.

2. Pievienojiet `traefik.tcp.*` vai `traefik.udp.*` etiķetes:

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

``HostSNI(`*`)`` atbilst jebkuram resursdatora nosaukumam un der protokoliem, kas nesūta SNI. `tls.passthrough=true` pārsūta neapstrādātu TLS savienojumu bez atšifrēšanas.

Datubāzes atvēršana internetam ir risks. Labāk atstājiet to iekšēju un pieslēdzieties caur lietotni.

## Iepriekš konfigurētie porti

Šie ieejas punkti pastāv arī bez `--tcp-ports`. IPv4 ieejas punktiem vajag `--public-ipv4`, bet IPv6 ieejas punktiem `--public-ipv6`.

| Ports | Lietojums |
|---|---|
| 80, 443 | HTTP (pāradresē uz HTTPS) un HTTPS |
| 3306, 5432, 6379, 27017, 11211 | MySQL/MariaDB, PostgreSQL, Redis, MongoDB, Memcached |
| 5672, 9092 | RabbitMQ, Kafka |
| 53 (UDP) | DNS |
| 10000-10010 | Dinamiskais diapazons automātiskai piešķiršanai |

## Saistītās lapas

- [Tīkls](/lv/docs/networking)
- [Maršrutēšanas etiķetes](/lv/docs/networking-labels)
- [TLS sertifikāti](/lv/docs/networking-tls)
