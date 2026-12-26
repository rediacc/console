---
title: "DNS ja portit"
description: "Luo koneelle DNS-tietueet ja välitä TCP- ja UDP-portit sähköpostille, tietokannoille ja muille kuin HTTP-pohjaisille palveluille."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.3
language: fi
sourceHash: "0a67d9157e3a0917"
---

# DNS ja portit

HTTP- ja HTTPS-liikenne reititetään isäntänimen perusteella, joten DNS:n täytyy osoittaa koneeseen. Muut protokollat käyttävät konekohtaisesti rekisteröityjä TCP- tai UDP-sisääntulopisteitä (entrypoint). Tällä sivulla käsitellään molemmat.

## DNS-tietueet

Kun `--cf-dns-token` on määritetty, `rdc machine infra push` luo koneen tietueet Cloudflareen ja `rdc repo up` luo säilökohtaisen jokerimerkkitietueen. Olemassa olevat tietueet päivitetään, kun IP-osoite muuttuu.

| Tietue | Luodaan komennolla | Käyttötarkoitus |
|---|---|---|
| `server-1.example.com` ja `*.server-1.example.com` | `rdc machine infra push` | Oman verkkotunnuksen reitit |
| `*.marketing.server-1.example.com` | `rdc repo up` | Yhden säilön automaattiset reitit |

Perusverkkotunnuksen jokerimerkkitietue `*.example.com`, jota tarvitaan esimerkiksi labelille `rediacc.domain=erp`, luodaan aina käsin.

Ilman Cloudflarea luo samat tietueet käsin A- (IPv4) ja AAAA-tietueina (IPv6). Jokainen kone saa omat tietueensa, jotka osoittavat sen omaan IP-osoitteeseen.

```
server-1.example.com                A     203.0.113.50
*.server-1.example.com              A     203.0.113.50
*.server-1.example.com              AAAA  2001:db8::1
*.marketing.server-1.example.com    A     203.0.113.50
*.example.com                       A     203.0.113.50
```

## TCP- ja UDP-porttien välittäminen

1. Rekisteröi portit ja lähetä asetukset koneelle:

   ```bash
   rdc machine infra set server-1 --tcp-ports 25,143,465,587,993 --udp-ports 53
   rdc machine infra push server-1
   ```

   Jokaisesta portista tulee sisääntulopiste, jonka nimi on `tcp-<port>` tai `udp-<port>`. Lähetä asetukset uudelleen aina, kun muutat luetteloa.

2. Lisää `traefik.tcp.*`- tai `traefik.udp.*`-labelit:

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

``HostSNI(`*`)`` vastaa mitä tahansa isäntänimeä, ja sitä käytetään protokollille, jotka eivät lähetä SNI-tietoa. `tls.passthrough=true` välittää raa'an TLS-yhteyden purkamatta sitä.

Tietokannan avaaminen internetiin on riski. Pidä se mieluummin sisäisenä ja muodosta yhteys sovelluksen kautta.

## Valmiiksi määritetyt portit

Nämä sisääntulopisteet ovat olemassa ilman `--tcp-ports`-valitsinta. IPv4-sisääntulopisteet tarvitsevat valitsimen `--public-ipv4` ja IPv6-sisääntulopisteet valitsimen `--public-ipv6`.

| Portti | Käyttö |
|---|---|
| 80, 443 | HTTP (ohjaa HTTPS:ään) ja HTTPS |
| 3306, 5432, 6379, 27017, 11211 | MySQL/MariaDB, PostgreSQL, Redis, MongoDB, Memcached |
| 5672, 9092 | RabbitMQ, Kafka |
| 53 (UDP) | DNS |
| 10000-10010 | Dynaaminen alue automaattista varausta varten |

## Aiheeseen liittyvää

- [Verkko](/fi/docs/networking)
- [Reitityslabelit](/fi/docs/networking-labels)
- [TLS-varmenteet](/fi/docs/networking-tls)
