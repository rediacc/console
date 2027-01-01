---
title: "Етикети за маршрутизиране"
description: "Насочете трафика към контейнери с автоматични етикети rediacc, собствени домейни, Traefik етикети и middleware."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.1
language: bg
sourceHash: "9f0afa574613391c"
---

# Етикети за маршрутизиране

Docker етикетите в `docker-compose.yml` казват на прокси сървъра как да насочва трафика към контейнер. Етикетите `rediacc.*` се добавят автоматично, а етикетите `traefik.*` се добавят ръчно за собствени домейни, TLS и middleware. За модела на маршрутизиране вижте [Мрежа](/bg/docs/networking).

## Автоматични етикети

`renet compose` добавя тези етикети. Те никога не се пишат ръчно.

| Етикет | Значение |
|---|---|
| `rediacc.service_name` | Идентичност на услугата |
| `rediacc.service_ip` | Назначен адрес на услугата |
| `rediacc.network_id` | Идентификатор на средата на хранилището |
| `rediacc.repo_name` | Име на хранилището |
| `rediacc.tcp_ports`, `rediacc.udp_ports` | Портовете, на които услугата слуша |

Контейнер само с тези етикети не получава маршрут от интернет. Вътрешните услуги, например бази данни и кешове, трябва да останат така. За да получи една услуга автоматичен HTTPS маршрут, добавете етикета `rediacc.service_port` с нейния HTTP порт.

## Собствен домейн с един етикет

`rediacc.domain` задава домейн, без да пишете правила за Traefik. Стойност без точки е кратко име и към нея се добавя основният домейн на машината. Стойност с точки се използва както е.

```yaml
labels:
  - "rediacc.domain=cloud"               # cloud.example.com
  - "rediacc.domain=cloud.example.com"   # used as given
```

Когато е конфигурирано име на машината, услугата получава два маршрута: `cloud.example.com` и `cloud.server-1.example.com`.

## Traefik етикети

`traefik.enable=true` казва на прокси сървъра да използва правилата на самия контейнер вместо автоматичен маршрут. Синтаксисът е стандартният на [Traefik v3](https://doc.traefik.io/traefik/routing/providers/docker/).

| Етикет | Предназначение |
|---|---|
| `traefik.http.routers.<name>.rule` | Правило за маршрутизиране, обикновено ``Host(`domain`)`` |
| `traefik.http.routers.<name>.entrypoints` | `websecure` (HTTPS по IPv4) и `websecure-v6` (HTTPS по IPv6) |
| `traefik.http.routers.<name>.tls.certresolver` | `letsencrypt` за автоматични сертификати |
| `traefik.http.services.<name>.loadbalancer.server.port` | Портът, на който приложението слуша вътре в контейнера |

`<name>` е произволен идентификатор, еднакъв във всички етикети на един маршрут.

```yaml
labels:
  - "traefik.enable=true"
  - "traefik.http.routers.myapp.rule=Host(`app.example.com`)"
  - "traefik.http.routers.myapp.entrypoints=websecure,websecure-v6"
  - "traefik.http.routers.myapp.tls.certresolver=letsencrypt"
  - "traefik.http.services.myapp.loadbalancer.server.port=8080"
```

Публичните HTTPS маршрути изискват първо да е конфигурирана инфраструктурата на машината. Вижте [TLS сертификати](/bg/docs/networking-tls) и [DNS и портове](/bg/docs/networking-dns-ports).

## Middleware

Middleware компонентите променят заявките и отговорите. Декларирайте един с етикети и го прикачете към рутера.

Включване на HSTS:

```yaml
labels:
  - "traefik.http.middlewares.myapp-hsts.headers.stsSeconds=15768000"
  - "traefik.http.middlewares.myapp-hsts.headers.stsIncludeSubdomains=true"
  - "traefik.http.routers.myapp.middlewares=myapp-hsts"
```

Разрешаване на големи качвания (тук 512 MB):

```yaml
labels:
  - "traefik.http.middlewares.myapp-buffering.buffering.maxRequestBodyBytes=536870912"
  - "traefik.http.routers.myapp.middlewares=myapp-buffering"
```

Няколко middleware компонента се свързват със запетаи: `traefik.http.routers.myapp.middlewares=myapp-hsts,myapp-buffering`. Останалите са изброени в [справочника за Traefik middleware](https://doc.traefik.io/traefik/middlewares/overview/).

## Свързани теми

- [Мрежа](/bg/docs/networking)
- [TLS сертификати](/bg/docs/networking-tls)
- [DNS и портове](/bg/docs/networking-dns-ports)
