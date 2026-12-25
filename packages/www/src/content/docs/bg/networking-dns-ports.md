---
title: "DNS и портове"
description: "Създайте DNS записи за машина и пренасочете TCP и UDP портове за поща, бази данни и други услуги извън HTTP."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.3
language: bg
sourceHash: "0a67d9157e3a0917"
---

# DNS и портове

HTTP и HTTPS трафикът се насочва по име на хост, затова DNS трябва да сочи към машината. Другите протоколи използват TCP или UDP входни точки, регистрирани за всяка машина. Тази страница описва и двете.

## DNS записи

Когато е конфигуриран `--cf-dns-token`, `rdc machine infra push` създава записите за машината в Cloudflare, а `rdc repo up` създава wildcard записа за всяко хранилище. Съществуващите записи се обновяват, когато IP адресът се промени.

| Запис | Създава се от | Обслужва |
|---|---|---|
| `server-1.example.com` и `*.server-1.example.com` | `rdc machine infra push` | Маршрути със собствен домейн |
| `*.marketing.server-1.example.com` | `rdc repo up` | Автоматичните маршрути на едно хранилище |

Wildcard записът за основния домейн `*.example.com`, нужен за етикети като `rediacc.domain=erp`, винаги се създава ръчно.

Без Cloudflare създайте същите записи ръчно като A (IPv4) и AAAA (IPv6). Всяка машина получава собствени записи, сочещи към нейния IP адрес.

```
server-1.example.com                A     203.0.113.50
*.server-1.example.com              A     203.0.113.50
*.server-1.example.com              AAAA  2001:db8::1
*.marketing.server-1.example.com    A     203.0.113.50
*.example.com                       A     203.0.113.50
```

## Пренасочване на TCP и UDP портове

1. Регистрирайте портовете, след което изпратете конфигурацията:

   ```bash
   rdc machine infra set server-1 --tcp-ports 25,143,465,587,993 --udp-ports 53
   rdc machine infra push server-1
   ```

   Всеки порт става входна точка с име `tcp-<port>` или `udp-<port>`. Изпращайте отново след всяка промяна в списъка.

2. Добавете етикети `traefik.tcp.*` или `traefik.udp.*`:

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

``HostSNI(`*`)`` съвпада с всяко име на хост, за протоколи, които не изпращат SNI. `tls.passthrough=true` препраща суровата TLS връзка, без да я декриптира.

Излагането на база данни към интернет е риск. По-добре я дръжте вътрешна и се свързвайте през приложението.

## Предварително конфигурирани портове

Тези входни точки съществуват без `--tcp-ports`. IPv4 входните точки изискват `--public-ipv4`, а IPv6 входните точки изискват `--public-ipv6`.

| Порт | Употреба |
|---|---|
| 80, 443 | HTTP (пренасочва към HTTPS) и HTTPS |
| 3306, 5432, 6379, 27017, 11211 | MySQL/MariaDB, PostgreSQL, Redis, MongoDB, Memcached |
| 5672, 9092 | RabbitMQ, Kafka |
| 53 (UDP) | DNS |
| 10000-10010 | Динамичен диапазон за автоматично разпределяне |

## Свързани теми

- [Мрежа](/bg/docs/networking)
- [Етикети за маршрутизиране](/bg/docs/networking-labels)
- [TLS сертификати](/bg/docs/networking-tls)
