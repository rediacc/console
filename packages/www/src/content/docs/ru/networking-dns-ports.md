---
title: "DNS и порты"
description: "Создание DNS-записей для машины и проброс портов TCP и UDP для почты, баз данных и других сервисов, не использующих HTTP."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.3
language: ru
sourceHash: "0a67d9157e3a0917"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# DNS и порты

Трафик HTTP и HTTPS маршрутизируется по имени хоста, поэтому DNS должен указывать на машину. Остальные протоколы используют точки входа TCP или UDP, регистрируемые для каждой машины. На этой странице описаны оба случая.

## DNS-записи

При настроенном `--cf-dns-token` `rdc machine infra push` создаёт записи машины в Cloudflare, а `rdc repo up` создаёт wildcard для каждого репозитория. Существующие записи обновляются при смене IP.

| Запись | Кем создаётся | Обслуживает |
|---|---|---|
| `server-1.example.com` и `*.server-1.example.com` | `rdc machine infra push` | Маршруты пользовательских доменов |
| `*.marketing.server-1.example.com` | `rdc repo up` | Автоматические маршруты одного репозитория |

Wildcard базового домена `*.example.com`, нужный для меток вроде `rediacc.domain=erp`, всегда создаётся вручную.

Без Cloudflare создайте те же записи вручную как A (IPv4) и AAAA (IPv6). У каждой машины свои записи, указывающие на её собственный IP.

```
server-1.example.com                A     203.0.113.50
*.server-1.example.com              A     203.0.113.50
*.server-1.example.com              AAAA  2001:db8::1
*.marketing.server-1.example.com    A     203.0.113.50
*.example.com                       A     203.0.113.50
```

## Проброс портов TCP и UDP

1. Зарегистрируйте порты, затем выполните push:

   ```bash
   rdc machine infra set server-1 --tcp-ports 25,143,465,587,993 --udp-ports 53
   rdc machine infra push server-1
   ```

   Каждый порт становится точкой входа с именем `tcp-<port>` или `udp-<port>`. Выполняйте push заново после каждого изменения списка.

2. Добавьте метки `traefik.tcp.*` или `traefik.udp.*`:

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

``HostSNI(`*`)`` подходит для любого имени хоста, для протоколов, которые не передают SNI. `tls.passthrough=true` пересылает необработанное TLS-соединение без расшифровки.

Открывать базу данных в интернет рискованно. Лучше оставить её внутренней и подключаться через приложение.

## Предварительно настроенные порты

Эти точки входа существуют без `--tcp-ports`. Точкам входа IPv4 нужен `--public-ipv4`, а точкам входа IPv6 нужен `--public-ipv6`.

| Порт | Назначение |
|---|---|
| 80, 443 | HTTP (с перенаправлением на HTTPS) и HTTPS |
| 3306, 5432, 6379, 27017, 11211 | MySQL/MariaDB, PostgreSQL, Redis, MongoDB, Memcached |
| 5672, 9092 | RabbitMQ, Kafka |
| 53 (UDP) | DNS |
| 10000-10010 | Динамический диапазон для автоматического выделения |

## Связанные материалы

- [Сеть](/ru/docs/networking)
- [Метки маршрутизации](/ru/docs/networking-labels)
- [Сертификаты TLS](/ru/docs/networking-tls)
