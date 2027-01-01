---
title: "Сеть"
description: "Как сервисы в изолированных репозиториях становятся доступными: сетевая изоляция на уровне ядра, обратный прокси, автоматические маршруты и полный пример развёртывания."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6
language: ru
sourceHash: "c501ddc0cf9286f5"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Сеть

Каждый репозиторий работает в собственном изолированном Docker daemon со своим частным диапазоном адресов. Обратный прокси на машине находит работающие контейнеры по их меткам и направляет к ним интернет-трафик, включая TLS и проброс TCP/UDP. На этой странице описаны модель и полное развёртывание. Подробности находятся на дочерних страницах.

О том, как сервисы получают свои адреса и как устроена система слотов `.rediacc.json`, читайте в разделе [Сервисы](/ru/docs/services-networking).

## Сетевая изоляция

Изоляция работает автоматически и требует ядра Linux 6.1 или новее.

- Сервисы, как обычно, привязываются к `0.0.0.0` или `127.0.0.1`. Каждый из них всё равно оказывается на своём назначенном адресе.
- Репозиторий не может обратиться к сервисам другого репозитория. С форками то же самое: соединение, которое форк устанавливает с адресами родителя, попадает на собственные сервисы форка, поэтому форк никогда не касается родителя (см. [Лимиты](/ru/docs/limits)).

## Как работает маршрутизация

Обратный прокси Traefik на каждой машине за несколько секунд подхватывает работающие контейнеры всех репозиториев, читает их метки и применяет результат: маршрутизацию HTTP/HTTPS, завершение TLS и проброс TCP/UDP.

Контейнер с меткой `rediacc.service_port`, запущенный через `renet compose`, становится маршрутизируемым без ручной настройки прокси. Обновление агента Rediacc на машине не прерывает трафик: прокси продолжает работать с последней известной конфигурацией, а контейнеры приложений остаются нетронутыми.

Маршрутизацией управляют два уровня меток:

- **Метки `rediacc.*`** подставляются автоматически. Сервис, который также задаёт `rediacc.service_port`, получает автоматический маршрут `{service}.{repo}.{machine}.{baseDomain}`. Форк получает `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`. С токеном Cloudflare он использует wildcard-сертификат родителя. Без токена каждый адрес получает [собственный сертификат](/ru/docs/networking-tls).
- **Метки `traefik.*`** пишутся в файле compose для пользовательских доменов, TLS и точек входа.

Оба уровня описаны в разделе [Метки маршрутизации](/ru/docs/networking-labels).

## Развёртывание веб-приложения

Здесь приложение разворачивается по адресу `app.example.com` с TLS. У базы данных нет меток Traefik, и она остаётся внутренней.

1. Один раз настройте машину ([Настройка машины](/ru/docs/setup#infrastructure-configuration)):

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --public-ipv4 203.0.113.50 --base-domain example.com \
     --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

2. Направьте A-запись `app.example.com` на публичный IP машины ([DNS и порты](/ru/docs/networking-dns-ports)).
3. Добавьте метки сервису в `docker-compose.yml`:

   ```yaml
   services:
     webapp:
       image: myregistry/webapp:latest
       labels:
         - "traefik.enable=true"
         - "traefik.http.routers.webapp.rule=Host(`app.example.com`)"
         - "traefik.http.routers.webapp.entrypoints=websecure,websecure-v6"
         - "traefik.http.routers.webapp.tls.certresolver=letsencrypt"
         - "traefik.http.services.webapp.loadbalancer.server.port=3000"
     postgres:
       image: postgres:17
   ```

4. Запустите репозиторий через Rediaccfile, в `up()` которого выполняется `renet compose -- up -d`:

   ```bash
   rdc repo up my-app
   ```

Через несколько секунд маршрут обнаруживается, запрашивается сертификат, и `https://app.example.com` работает.

## Устранение неполадок

Агент Rediacc на машине сообщает о состоянии прокси, его маршрутах и их работоспособности. С рабочей станции:

```bash
rdc term connect server-1 -c "sudo renet proxy status"
rdc term connect server-1 -c "sudo renet proxy routes"
rdc term connect server-1 -c "sudo renet proxy health"
```

| Проблема | Причина | Решение |
|---|---|---|
| Сервиса нет среди маршрутов | Контейнер остановлен или нет меток | Проверьте контейнер в daemon репозитория и его метки |
| Сертификат не выпущен | DNS не указывает на машину или токен Cloudflare недействителен | Проверьте разрешение DNS и права токена |
| 502 Bad Gateway | Приложение не слушает порт `loadbalancer.server.port` | Сопоставьте порт с приложением |
| Порт TCP недоступен | Порт не зарегистрирован | Выполните `rdc machine infra set <machine> --tcp-ports ...`, затем `rdc machine infra push` |
| Ретранслятор (STUN/TURN) недоступен | Адреса кэшируются при запуске | Пересоздайте сервис после смены DNS или IP |

## Связанные материалы

- [Метки маршрутизации](/ru/docs/networking-labels)
- [Сертификаты TLS](/ru/docs/networking-tls)
- [DNS и порты](/ru/docs/networking-dns-ports)
- [Сервисы](/ru/docs/services)
- [Настройка машины](/ru/docs/setup)
