---
title: "DNS ir prievadai"
description: "Sukurkite įrenginio DNS įrašus ir persiųskite TCP bei UDP prievadus paštui, duomenų bazėms ir kitoms ne HTTP paslaugoms."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.3
language: lt
sourceHash: "0a67d9157e3a0917"
---

# DNS ir prievadai

HTTP ir HTTPS srautas nukreipiamas pagal serverio vardą, todėl DNS turi rodyti į įrenginį. Kiti protokolai naudoja kiekvienam įrenginiui registruojamus TCP arba UDP įėjimo taškus (entrypoint). Šiame puslapyje aprašoma ir viena, ir kita.

## DNS įrašai

Sukonfigūravus `--cf-dns-token`, `rdc machine infra push` sukuria įrenginio įrašus Cloudflare, o `rdc repo up` sukuria kiekvienos saugyklos pakaitinį (wildcard) įrašą. Pasikeitus IP, esami įrašai atnaujinami.

| Įrašas | Kas sukuria | Aptarnauja |
|---|---|---|
| `server-1.example.com` ir `*.server-1.example.com` | `rdc machine infra push` | Nuosavo domeno maršrutus |
| `*.marketing.server-1.example.com` | `rdc repo up` | Vienos saugyklos automatinius maršrutus |

Bazinio domeno pakaitinis įrašas `*.example.com`, kurio reikia tokioms žymoms kaip `rediacc.domain=erp`, visada kuriamas rankiniu būdu.

Be Cloudflare tuos pačius įrašus sukurkite rankiniu būdu kaip A (IPv4) ir AAAA (IPv6). Kiekvienas įrenginys gauna savo įrašus, rodančius į jo IP.

```
server-1.example.com                A     203.0.113.50
*.server-1.example.com              A     203.0.113.50
*.server-1.example.com              AAAA  2001:db8::1
*.marketing.server-1.example.com    A     203.0.113.50
*.example.com                       A     203.0.113.50
```

## TCP ir UDP prievadų persiuntimas

1. Užregistruokite prievadus ir išsiųskite pakeitimus:

   ```bash
   rdc machine infra set server-1 --tcp-ports 25,143,465,587,993 --udp-ports 53
   rdc machine infra push server-1
   ```

   Kiekvienas prievadas tampa įėjimo tašku pavadinimu `tcp-<port>` arba `udp-<port>`. Po kiekvieno sąrašo pakeitimo išsiųskite iš naujo.

2. Pridėkite `traefik.tcp.*` arba `traefik.udp.*` žymas:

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

``HostSNI(`*`)`` atitinka bet kurį serverio vardą ir tinka protokolams, kurie nesiunčia SNI. `tls.passthrough=true` persiunčia neapdorotą TLS jungtį jos neiššifruodamas.

Atverti duomenų bazę internetui yra rizikinga. Geriau palikite ją vidinę ir junkitės per programą.

## Iš anksto sukonfigūruoti prievadai

Šie įėjimo taškai yra ir be `--tcp-ports`. IPv4 įėjimo taškams reikia `--public-ipv4`, o IPv6 įėjimo taškams reikia `--public-ipv6`.

| Prievadas | Paskirtis |
|---|---|
| 80, 443 | HTTP (peradresuojama į HTTPS) ir HTTPS |
| 3306, 5432, 6379, 27017, 11211 | MySQL/MariaDB, PostgreSQL, Redis, MongoDB, Memcached |
| 5672, 9092 | RabbitMQ, Kafka |
| 53 (UDP) | DNS |
| 10000-10010 | Dinaminis automatinio skyrimo rėžis |

## Susiję puslapiai

- [Tinklas](/lt/docs/networking)
- [Maršrutizavimo žymos](/lt/docs/networking-labels)
- [TLS sertifikatai](/lt/docs/networking-tls)
