---
title: "DNS i porty"
description: "Utwórz rekordy DNS dla maszyny i przekieruj porty TCP i UDP dla poczty, baz danych i innych usług spoza HTTP."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.3
language: pl
sourceHash: "0a67d9157e3a0917"
---

# DNS i porty

Ruch HTTP i HTTPS jest kierowany według nazwy hosta, więc DNS musi wskazywać maszynę. Inne protokoły korzystają z punktów wejścia TCP lub UDP rejestrowanych osobno dla każdej maszyny. Ta strona opisuje oba przypadki.

## Rekordy DNS

Przy skonfigurowanym `--cf-dns-token` polecenie `rdc machine infra push` tworzy rekordy maszyny w Cloudflare, a `rdc repo up` tworzy rekord wieloznaczny dla każdego repozytorium. Istniejące rekordy są aktualizowane po zmianie adresu IP.

| Rekord | Tworzy | Obsługuje |
|---|---|---|
| `server-1.example.com` i `*.server-1.example.com` | `rdc machine infra push` | Trasy z własną domeną |
| `*.marketing.server-1.example.com` | `rdc repo up` | Automatyczne trasy jednego repozytorium |

Rekord wieloznaczny domeny bazowej `*.example.com`, potrzebny dla etykiet takich jak `rediacc.domain=erp`, zawsze tworzy się ręcznie.

Bez Cloudflare utwórz te same rekordy ręcznie jako A (IPv4) i AAAA (IPv6). Każda maszyna ma własne rekordy wskazujące jej własny adres IP.

```
server-1.example.com                A     203.0.113.50
*.server-1.example.com              A     203.0.113.50
*.server-1.example.com              AAAA  2001:db8::1
*.marketing.server-1.example.com    A     203.0.113.50
*.example.com                       A     203.0.113.50
```

## Przekierowanie portów TCP i UDP

1. Zarejestruj porty, a potem wyślij konfigurację:

   ```bash
   rdc machine infra set server-1 --tcp-ports 25,143,465,587,993 --udp-ports 53
   rdc machine infra push server-1
   ```

   Każdy port staje się punktem wejścia o nazwie `tcp-<port>` lub `udp-<port>`. Wyślij konfigurację ponownie po każdej zmianie listy.

2. Dodaj etykiety `traefik.tcp.*` lub `traefik.udp.*`:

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

``HostSNI(`*`)`` pasuje do każdej nazwy hosta, dla protokołów, które nie wysyłają SNI. `tls.passthrough=true` przekazuje surowe połączenie TLS bez odszyfrowania.

Udostępnienie bazy danych w internecie to ryzyko. Lepiej zostawić ją dostępną tylko wewnętrznie i łączyć się przez aplikację.

## Porty skonfigurowane wstępnie

Te punkty wejścia istnieją bez `--tcp-ports`. Punkty wejścia IPv4 wymagają `--public-ipv4`, a punkty wejścia IPv6 wymagają `--public-ipv6`.

| Port | Zastosowanie |
|---|---|
| 80, 443 | HTTP (przekierowuje na HTTPS) i HTTPS |
| 3306, 5432, 6379, 27017, 11211 | MySQL/MariaDB, PostgreSQL, Redis, MongoDB, Memcached |
| 5672, 9092 | RabbitMQ, Kafka |
| 53 (UDP) | DNS |
| 10000-10010 | Zakres dynamiczny do automatycznego przydziału |

## Powiązane

- [Sieć](/pl/docs/networking)
- [Etykiety routingu](/pl/docs/networking-labels)
- [Certyfikaty TLS](/pl/docs/networking-tls)
