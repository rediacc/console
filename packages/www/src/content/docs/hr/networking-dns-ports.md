---
title: "DNS i portovi"
description: "Stvorite DNS zapise za stroj i proslijedite TCP i UDP portove za poštu, baze podataka i druge usluge koje ne koriste HTTP."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.3
language: hr
sourceHash: "0a67d9157e3a0917"
---

# DNS i portovi

HTTP i HTTPS promet usmjerava se prema nazivu hosta, pa DNS mora pokazivati na stroj. Drugi protokoli koriste TCP ili UDP ulazne točke registrirane po stroju. Ova stranica opisuje oboje.

## DNS zapisi

Kad je konfiguriran `--cf-dns-token`, `rdc machine infra push` stvara zapise stroja u Cloudflareu, a `rdc repo up` stvara zamjenski (wildcard) zapis za pojedini repozitorij. Postojeći se zapisi ažuriraju kad se IP promijeni.

| Zapis | Tko ga stvara | Čemu služi |
|---|---|---|
| `server-1.example.com` i `*.server-1.example.com` | `rdc machine infra push` | Rute s vlastitom domenom |
| `*.marketing.server-1.example.com` | `rdc repo up` | Automatske rute jednog repozitorija |

Zamjenski zapis osnovne domene `*.example.com`, potreban za oznake poput `rediacc.domain=erp`, uvijek se stvara ručno.

Bez Cloudflarea iste zapise stvorite ručno kao A (IPv4) i AAAA (IPv6). Svaki stroj dobiva vlastite zapise koji pokazuju na njegovu IP adresu.

```
server-1.example.com                A     203.0.113.50
*.server-1.example.com              A     203.0.113.50
*.server-1.example.com              AAAA  2001:db8::1
*.marketing.server-1.example.com    A     203.0.113.50
*.example.com                       A     203.0.113.50
```

## Prosljeđivanje TCP i UDP portova

1. Registrirajte portove, a zatim ih pošaljite na stroj:

   ```bash
   rdc machine infra set server-1 --tcp-ports 25,143,465,587,993 --udp-ports 53
   rdc machine infra push server-1
   ```

   Svaki port postaje ulazna točka naziva `tcp-<port>` ili `udp-<port>`. Nakon svake promjene popisa ponovno pokrenite push.

2. Dodajte oznake `traefik.tcp.*` ili `traefik.udp.*`:

   ```yaml
   labels:
     - "traefik.enable=true"
     # Obični SMTP: bez SNI-ja, odgovara svakom hostu
     - "traefik.tcp.routers.mail-smtp.entrypoints=tcp-25"
     - "traefik.tcp.routers.mail-smtp.rule=HostSNI(`*`)"
     - "traefik.tcp.routers.mail-smtp.service=mail-smtp"
     - "traefik.tcp.services.mail-smtp.loadbalancer.server.port=25"
     # IMAPS: TLS prolazi netaknut, a završava ga aplikacija
     - "traefik.tcp.routers.mail-imaps.entrypoints=tcp-993"
     - "traefik.tcp.routers.mail-imaps.rule=HostSNI(`mail.example.com`)"
     - "traefik.tcp.routers.mail-imaps.tls.passthrough=true"
     - "traefik.tcp.routers.mail-imaps.service=mail-imaps"
     - "traefik.tcp.services.mail-imaps.loadbalancer.server.port=993"
   ```

``HostSNI(`*`)`` odgovara svakom nazivu hosta, za protokole koji ne šalju SNI. `tls.passthrough=true` prosljeđuje sirovu TLS vezu bez dešifriranja.

Izlaganje baze podataka internetu predstavlja rizik. Radije je zadržite dostupnom samo interno i povezujte se preko aplikacije.

## Unaprijed konfigurirani portovi

Ove ulazne točke postoje i bez `--tcp-ports`. IPv4 ulazne točke trebaju `--public-ipv4`, a IPv6 ulazne točke `--public-ipv6`.

| Port | Namjena |
|---|---|
| 80, 443 | HTTP (preusmjerava na HTTPS) i HTTPS |
| 3306, 5432, 6379, 27017, 11211 | MySQL/MariaDB, PostgreSQL, Redis, MongoDB, Memcached |
| 5672, 9092 | RabbitMQ, Kafka |
| 53 (UDP) | DNS |
| 10000-10010 | Dinamički raspon za automatsku dodjelu |

## Povezano

- [Umrežavanje](/hr/docs/networking)
- [Oznake za usmjeravanje](/hr/docs/networking-labels)
- [TLS certifikati](/hr/docs/networking-tls)
