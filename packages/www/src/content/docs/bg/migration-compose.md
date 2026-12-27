---
title: "Мигриране на Compose файлове"
description: "Адаптирайте docker-compose.yml за хранилище на Rediacc: мрежа на хоста, имена на услуги и автоматично обвързване."
category: "Guides"
tags:
  - migration
  - containers
subcategory: data-protection
order: 11.1
language: bg
sourceHash: "c83e1490d45712ec"
---

# Мигриране на Compose файлове

Всяко хранилище има собствен Docker демон, а всяка негова услуга получава собствен адрес. Compose файл, писан за обикновен Docker, трябва да се почисти от няколко реда, преди да работи с `renet compose`, командата на агента на Rediacc, която стартира услугите. Нищо не се добавя.

`rdc repo import-check` изброява промените, от които се нуждае един compose файл, проверени спрямо правилата, които хранилището прилага. Вижте [Първо проверете приложението](/bg/docs/migration#check-the-app-first).

## Преди и след

Традиционен файл:

```yaml
services:
  postgres:
    image: postgres:16
    ports:
      - "5432:5432"
    volumes:
      - ./data/postgres:/var/lib/postgresql/data
    environment:
      POSTGRES_PASSWORD: secret

  app:
    image: my-app:latest
    ports:
      - "8080:8080"
    environment:
      DATABASE_URL: postgresql://postgres:secret@postgres:5432/mydb
```

Файл в хранилище:

```yaml
services:
  postgres:
    image: postgres:16
    volumes:
      - ./data/postgres:/var/lib/postgresql/data
    environment:
      POSTGRES_PASSWORD: secret

  app:
    image: my-app:latest
    environment:
      DATABASE_URL: postgresql://postgres:secret@postgres:5432/mydb
```

## Какво се променя

1. **Премахнете съпоставянията `ports:`.** Мрежата на хоста ги пренебрегва. За да изложите услуга по HTTP, добавете етикета `rediacc.service_port`. Пренасочването на TCP и UDP използва `rediacc.tcp_ports` и `rediacc.udp_ports`.
2. **Премахнете `network_mode`.** `renet compose` задава мрежа на хоста за всяка услуга.
3. **Запазете политиките за рестартиране.** Те се обработват автоматично, а спрените контейнери се възстановяват от наблюдаващ процес.
4. **Свързвайте се по име на услуга.** Всяко име на услуга се преобразува до правилния адрес в хранилището, например `postgres` или `redis`. Директните IP адреси в низовете за връзка, особено записаните в бази данни или конфигурационни файлове, нарушават изолацията на разклоненията. Имената се преобразуват правилно във всяко разклонение.
5. **Не променяйте обвързването.** Услугата може да слуша на `0.0.0.0` или `localhost` и пак се озовава на собствен адрес. Конфликти на портове между хранилищата не могат да възникнат.

Адресът на услугата е достъпен и като `{SERVICE}_IP`: името на услугата с главни букви и с долни черти вместо тирета. Услугата `listmonk-app` става `LISTMONK_APP_IP`. Изричното обвързване към него е по избор.

## Блокирани настройки

`privileged: true`, `pid: host`, `ipc: host` и bind mount от хоста към системни пътища се отхвърлят. Не задавайте етикетите, които `renet compose` добавя, например `rediacc.service_ip`. Етикетите за ръчно задаване са изброени в [Етикети за маршрутизиране](/bg/docs/networking-labels).

## Проверка на резултата

```bash
rdc repo up my-project
rdc repo logs my-project -c <container>
```

Ако услуга се държи неправилно, проверете дали е стартирана с `renet compose`, а не с `docker compose`.

## Свързани теми

- [Ръководство за миграция](/bg/docs/migration)
- [Мрежата на услугите](/bg/docs/services-networking) за присвояването на адреси
- [Мрежа](/bg/docs/networking) за маршрути и домейни
- [Правилата на Rediacc](/bg/docs/rules-of-rediacc)
