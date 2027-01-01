---
title: "Мрежа"
description: "Как услугите в изолирани хранилища стават достъпни: мрежова изолация от ядрото, обратен прокси сървър, автоматични маршрути и пример за внедряване."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6
language: bg
sourceHash: "c501ddc0cf9286f5"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Мрежа

Всяко хранилище работи в собствен изолиран Docker демон със собствен частен адресен диапазон. Обратен прокси сървър на машината открива работещите контейнери по етикетите им и насочва към тях трафика от интернет, включително TLS и препращане на TCP/UDP. Тази страница описва модела и едно пълно внедряване. Подробностите са в подстраниците.

За това как услугите получават адресите си и за системата от слотове в `.rediacc.json` вижте [Мрежата на услугите](/bg/docs/services-networking).

## Мрежова изолация

Изолацията е автоматична и изисква ядро на Linux 6.1 или по-ново.

- Услугите слушат на `0.0.0.0` или `127.0.0.1` както обикновено. Всяка пак се озовава на собствения си назначен адрес.
- Хранилище не може да достигне услугите на друго хранилище. С разклоненията е същото: връзка, която разклонение отваря към адресите на родителя си, стига до услугите на самото разклонение, така че то никога не стига до родителя (вижте [Ограничения](/bg/docs/limits)).

## Как работи маршрутизирането

Обратен прокси сървър Traefik на всяка машина за секунди открива работещите контейнери от всички хранилища, чете етикетите им и прилага резултата: HTTP/HTTPS маршрутизиране, прекратяване на TLS и препращане на TCP/UDP.

Контейнер с етикета `rediacc.service_port`, стартиран с `renet compose`, става достъпен без ръчна настройка на прокси сървъра. Актуализацията на агента на Rediacc на машина не прекъсва трафика: прокси сървърът продължава с последната известна конфигурация, а контейнерите на приложенията остават непроменени.

Маршрутизирането се управлява от две групи етикети:

- **Етикетите `rediacc.*`** се добавят автоматично. Услуга, която задава и `rediacc.service_port`, получава автоматичен маршрут, `{service}.{repo}.{machine}.{baseDomain}`. Разклонение получава `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`. С токен на Cloudflare то ползва wildcard сертификата на родителя. Без токен всеки адрес получава [собствен сертификат](/bg/docs/networking-tls).
- **Етикетите `traefik.*`** се пишат в compose файла за собствени домейни, TLS и входни точки.

Вижте [Етикети за маршрутизиране](/bg/docs/networking-labels) за двете групи.

## Внедряване на уеб приложение

Така се внедрява приложение на `app.example.com` с TLS. Базата данни няма етикети на Traefik и остава вътрешна.

1. Настройте машината веднъж ([Настройка на машината](/bg/docs/setup#infrastructure-configuration)):

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --public-ipv4 203.0.113.50 --base-domain example.com \
     --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

2. Насочете A запис `app.example.com` към публичния IP адрес на машината ([DNS и портове](/bg/docs/networking-dns-ports)).
3. Добавете етикети към услугата в `docker-compose.yml`:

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

4. Стартирайте хранилището от Rediaccfile, чиято функция `up()` изпълнява `renet compose -- up -d`:

   ```bash
   rdc repo up my-app
   ```

За секунди маршрутът се открива и се заявява сертификат, а `https://app.example.com` е достъпен.

## Отстраняване на проблеми

Агентът на Rediacc на машината отчита състоянието на прокси сървъра, маршрутите му и тяхната изправност. От работната станция:

```bash
rdc term connect server-1 -c "sudo renet proxy status"
rdc term connect server-1 -c "sudo renet proxy routes"
rdc term connect server-1 -c "sudo renet proxy health"
```

| Проблем | Причина | Решение |
|---|---|---|
| Услугата липсва в маршрутите | Контейнерът е спрян или липсват етикети | Проверете контейнера в демона на хранилището и етикетите му |
| Не е издаден сертификат | DNS не сочи към машината или токенът на Cloudflare е невалиден | Проверете дали DNS връща правилния адрес и правата на токена |
| 502 Bad Gateway | Приложението не слуша на `loadbalancer.server.port` | Изравнете порта с този на приложението |
| TCP портът е недостъпен | Портът не е регистриран | Изпълнете `rdc machine infra set <machine> --tcp-ports ...`, после `rdc machine infra push` |
| Релето (STUN/TURN) е недостъпно | Адресите са кеширани при стартиране | Създайте услугата отново след промени в DNS или IP адреса |

## Свързани теми

- [Етикети за маршрутизиране](/bg/docs/networking-labels)
- [TLS сертификати](/bg/docs/networking-tls)
- [DNS и портове](/bg/docs/networking-dns-ports)
- [Услуги](/bg/docs/services)
- [Настройка на машина](/bg/docs/setup)
