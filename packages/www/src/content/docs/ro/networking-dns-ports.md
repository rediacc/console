---
title: "DNS și porturi"
description: "Creați înregistrări DNS pentru un sistem și redirecționați porturi TCP și UDP pentru e-mail, baze de date și alte servicii non-HTTP."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.3
language: ro
sourceHash: "0a67d9157e3a0917"
---

# DNS și porturi

Traficul HTTP și HTTPS este direcționat după numele de gazdă, deci DNS trebuie să indice sistemul. Celelalte protocoale folosesc puncte de intrare TCP sau UDP înregistrate pentru fiecare sistem. Această pagină descrie ambele cazuri.

## Înregistrări DNS

Când `--cf-dns-token` este configurat, `rdc machine infra push` creează înregistrările sistemului în Cloudflare, iar `rdc repo up` creează wildcard-ul pentru fiecare depozit. Înregistrările existente sunt actualizate când se schimbă adresa IP.

| Înregistrare | Creată de | Servește |
|---|---|---|
| `server-1.example.com` și `*.server-1.example.com` | `rdc machine infra push` | Rutele cu domeniu propriu |
| `*.marketing.server-1.example.com` | `rdc repo up` | Rutele automate ale unui depozit |

Wildcard-ul domeniului de bază `*.example.com`, necesar pentru etichete precum `rediacc.domain=erp`, se creează întotdeauna manual.

Fără Cloudflare, creați manual aceleași înregistrări, de tip A (IPv4) și AAAA (IPv6). Fiecare sistem primește propriile înregistrări, care indică propria adresă IP.

```
server-1.example.com                A     203.0.113.50
*.server-1.example.com              A     203.0.113.50
*.server-1.example.com              AAAA  2001:db8::1
*.marketing.server-1.example.com    A     203.0.113.50
*.example.com                       A     203.0.113.50
```

## Redirecționarea porturilor TCP și UDP

1. Înregistrați porturile, apoi trimiteți configurația:

   ```bash
   rdc machine infra set server-1 --tcp-ports 25,143,465,587,993 --udp-ports 53
   rdc machine infra push server-1
   ```

   Fiecare port devine un punct de intrare numit `tcp-<port>` sau `udp-<port>`. Trimiteți din nou după fiecare modificare a listei.

2. Adăugați etichete `traefik.tcp.*` sau `traefik.udp.*`:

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

``HostSNI(`*`)`` se potrivește cu orice nume de gazdă, pentru protocoalele care nu trimit SNI. `tls.passthrough=true` transmite conexiunea TLS brută fără să o decripteze.

Expunerea unei baze de date în internet este un risc. Este de preferat să o păstrați internă și să vă conectați prin aplicație.

## Porturi preconfigurate

Aceste puncte de intrare există fără `--tcp-ports`. Punctele de intrare IPv4 au nevoie de `--public-ipv4`, iar cele IPv6 de `--public-ipv6`.

| Port | Utilizare |
|---|---|
| 80, 443 | HTTP (redirecționează către HTTPS) și HTTPS |
| 3306, 5432, 6379, 27017, 11211 | MySQL/MariaDB, PostgreSQL, Redis, MongoDB, Memcached |
| 5672, 9092 | RabbitMQ, Kafka |
| 53 (UDP) | DNS |
| 10000-10010 | Interval dinamic pentru alocare automată |

## Pagini conexe

- [Rețea](/ro/docs/networking)
- [Etichete de rutare](/ro/docs/networking-labels)
- [Certificate TLS](/ro/docs/networking-tls)
