---
title: "Перенос файлов compose"
description: "Адаптация docker-compose.yml для репозитория Rediacc: сеть хоста, имена сервисов и автоматическая привязка."
category: "Guides"
tags:
  - migration
  - containers
subcategory: data-protection
order: 11.1
language: ru
sourceHash: "c83e1490d45712ec"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

# Перенос файлов compose

Каждый репозиторий запускает собственный Docker daemon, и каждый его сервис получает собственный адрес. Чтобы файл compose, написанный для обычного Docker, работал через `renet compose` (это команда агента Rediacc, которая запускает сервисы), из него нужно удалить несколько строк. Ничего добавлять не требуется.

`rdc repo import-check` перечисляет изменения, нужные файлу compose, сверяя его с правилами, которые применяет репозиторий. См. [Сначала проверьте приложение](/ru/docs/migration#check-the-app-first).

## До и после

Обычный файл:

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

Файл репозитория:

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

## Что меняется

1. **Удалите сопоставления `ports:`.** Сеть хоста их игнорирует. Чтобы открыть сервис по HTTP, добавьте метку `rediacc.service_port`. Проброс TCP и UDP использует `rediacc.tcp_ports` и `rediacc.udp_ports`.
2. **Удалите `network_mode`.** `renet compose` включает сеть хоста для каждого сервиса.
3. **Оставьте политики перезапуска.** Они обрабатываются автоматически, а остановленные контейнеры восстанавливает сторож.
4. **Подключайтесь по имени сервиса.** Каждое имя сервиса разрешается в правильный адрес внутри репозитория, например `postgres` или `redis`. Голые IP-адреса в строках подключения, особенно хранящиеся в базах данных или файлах конфигурации, нарушают изоляцию форков. Имена правильно разрешаются в каждом форке.
5. **Не трогайте привязку.** Сервис может слушать `0.0.0.0` или `localhost` и всё равно окажется на собственном адресе. Конфликтов портов между репозиториями не бывает.

Адрес сервиса также доступен как `{SERVICE}_IP`: имя сервиса заглавными буквами, дефисы заменены подчёркиваниями. Сервис `listmonk-app` становится `LISTMONK_APP_IP`. Явная привязка к нему необязательна.

## Заблокированные параметры

`privileged: true`, `pid: host`, `ipc: host` и монтирование системных путей хоста отклоняются. Не задавайте метки, которые подставляет `renet compose`, например `rediacc.service_ip`. Метки, которые задаются вручную, перечислены в разделе [Метки маршрутизации](/ru/docs/networking-labels).

## Проверка результата

```bash
rdc repo up my-project
rdc repo logs my-project -c <container>
```

Если сервис работает неправильно, убедитесь, что он запущен через `renet compose`, а не `docker compose`.

## Связанные материалы

- [Руководство по миграции](/ru/docs/migration)
- [Сервисы](/ru/docs/services-networking): назначение адресов
- [Сеть](/ru/docs/networking): маршруты и домены
- [Правила Rediacc](/ru/docs/rules-of-rediacc)
