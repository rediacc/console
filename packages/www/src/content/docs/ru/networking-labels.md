---
title: "Метки маршрутизации"
description: "Маршрутизация трафика к контейнерам автоматическими метками rediacc, пользовательскими доменами, метками Traefik и middleware."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.1
language: ru
sourceHash: "9f0afa574613391c"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Метки маршрутизации

Метки Docker в `docker-compose.yml` сообщают прокси, как направлять трафик к контейнеру. Метки `rediacc.*` подставляются автоматически, а метки `traefik.*` добавляются вручную для пользовательских доменов, TLS и middleware. О модели маршрутизации читайте в разделе [Сеть](/ru/docs/networking).

## Автоматические метки

`renet compose` подставляет эти метки сам. Вручную их не пишут.

| Метка | Значение |
|---|---|
| `rediacc.service_name` | Идентичность сервиса |
| `rediacc.service_ip` | Назначенный адрес сервиса |
| `rediacc.network_id` | Идентификатор окружения репозитория |
| `rediacc.repo_name` | Имя репозитория |
| `rediacc.tcp_ports`, `rediacc.udp_ports` | Порты, которые слушает сервис |

Контейнер только с этими метками не получает маршрута из интернета. Внутренние сервисы, такие как базы данных и кэши, должны оставаться в этом состоянии. Чтобы дать сервису автоматический HTTPS-маршрут, добавьте метку `rediacc.service_port` с его HTTP-портом.

## Пользовательский домен одной меткой

`rediacc.domain` задаёт домен без написания правил Traefik. Значение без точек это короткое имя, к которому добавляется базовый домен машины. Значение с точками используется как есть.

```yaml
labels:
  - "rediacc.domain=cloud"               # cloud.example.com
  - "rediacc.domain=cloud.example.com"   # used as given
```

Если у машины задано имя, сервис получает два маршрута: `cloud.example.com` и `cloud.server-1.example.com`.

## Метки Traefik

`traefik.enable=true` сообщает прокси, что нужно использовать собственные правила контейнера вместо автоматического маршрута. Синтаксис стандартный для [Traefik v3](https://doc.traefik.io/traefik/routing/providers/docker/).

| Метка | Назначение |
|---|---|
| `traefik.http.routers.<name>.rule` | Правило маршрутизации, обычно ``Host(`domain`)`` |
| `traefik.http.routers.<name>.entrypoints` | `websecure` (HTTPS по IPv4) и `websecure-v6` (HTTPS по IPv6) |
| `traefik.http.routers.<name>.tls.certresolver` | `letsencrypt` для автоматических сертификатов |
| `traefik.http.services.<name>.loadbalancer.server.port` | Порт, который приложение слушает внутри контейнера |

`<name>` это любой идентификатор, одинаковый во всех метках одного маршрута.

```yaml
labels:
  - "traefik.enable=true"
  - "traefik.http.routers.myapp.rule=Host(`app.example.com`)"
  - "traefik.http.routers.myapp.entrypoints=websecure,websecure-v6"
  - "traefik.http.routers.myapp.tls.certresolver=letsencrypt"
  - "traefik.http.services.myapp.loadbalancer.server.port=8080"
```

Публичным маршрутам HTTPS сначала нужна настроенная инфраструктура машины. См. [Сертификаты TLS](/ru/docs/networking-tls) и [DNS и порты](/ru/docs/networking-dns-ports).

## Middleware

Middleware изменяют запросы и ответы. Объявите его метками и привяжите к роутеру.

Включение HSTS:

```yaml
labels:
  - "traefik.http.middlewares.myapp-hsts.headers.stsSeconds=15768000"
  - "traefik.http.middlewares.myapp-hsts.headers.stsIncludeSubdomains=true"
  - "traefik.http.routers.myapp.middlewares=myapp-hsts"
```

Разрешение больших загрузок (здесь 512 МБ):

```yaml
labels:
  - "traefik.http.middlewares.myapp-buffering.buffering.maxRequestBodyBytes=536870912"
  - "traefik.http.routers.myapp.middlewares=myapp-buffering"
```

Несколько middleware объединяются через запятую: `traefik.http.routers.myapp.middlewares=myapp-hsts,myapp-buffering`. Остальные перечислены в [справочнике middleware Traefik](https://doc.traefik.io/traefik/middlewares/overview/).

## Связанные материалы

- [Сеть](/ru/docs/networking)
- [Сертификаты TLS](/ru/docs/networking-tls)
- [DNS и порты](/ru/docs/networking-dns-ports)
