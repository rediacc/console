---
title: "Справочник по серверу"
description: "Структура каталогов, службы systemd и повседневные сценарии для работы напрямую на сервере Rediacc."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3
language: ru
sourceHash: "2c30e5a8e1477481"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Справочник по серверу

На этой странице описано, как сервер Rediacc выглядит по SSH: где лежат файлы, какие службы работают и как выполнять типичные задачи. Большая часть работы выполняется с рабочей станции через `rdc`. Прямой доступ к серверу нужен для отладки. Об архитектуре читайте в разделе [Архитектура](/ru/docs/architecture), а о различии двух инструментов в разделе [rdc и renet](/ru/docs/rdc-vs-renet).

## Структура каталогов

```
/mnt/rediacc/                          основное хранилище данных
├── repositories/{uuid}                зашифрованные образы дисков (LUKS)
├── mounts/{uuid}/                     расшифрованный репозиторий
│   ├── .rediacc.json                  сопоставление сервисов со слотами IP
│   ├── .rediacc/docker/               данные Docker daemon
│   └── {service}/                     docker-compose.yml, Rediaccfile, data/
└── immovable/                         общее содержимое только для чтения

/opt/rediacc/proxy/                    конфигурация обратного прокси и сертификаты
/run/rediacc/net-{id}/docker-{id}.sock сокет Docker каждого репозитория
```

`{id}` это идентификатор сети репозитория, который показывает `renet list repositories`.

## Службы systemd

У каждого репозитория есть такие юниты:

| Юнит | Назначение |
|---|---|
| `rediacc-docker-{id}.service` и `.socket` | Изолированный Docker daemon и его сокет |
| `rediacc-loopback-{id}.service` | Псевдонимы loopback-адресов |
| `rediacc-k3s-{id}.service` | Узел кластера (только на хостах кластера) |

Общие для всех репозиториев:

| Юнит | Назначение |
|---|---|
| `rediacc-router.service` | Обнаружение маршрутов |
| `rediacc-autostart.service` | Монтирует репозитории при загрузке |
| `rediacc-autostart-reconcile.timer` | Каждые несколько минут перезапускает репозитории автозапуска, которые перестали работать |

## Типичные задачи

Все команды `renet` требуют root. Для `renet compose` и `renet docker` перед передаваемыми аргументами нужен `--`.

### Выполнение команды в контейнере

```bash
sudo renet docker --network-id {id} -- exec -it {container} bash
```

### Пересоздание сервисов после изменения конфигурации

Выполняйте из каталога, содержащего `docker-compose.yml`:

```bash
sudo renet compose -- up -d
```

Изменившиеся контейнеры пересоздаются.

### Как узнать, какой daemon запускает контейнер

```bash
renet list containers
```

К тому же сокету Docker можно обратиться напрямую: `DOCKER_HOST=unix:///run/rediacc/net-{id}/docker-{id}.sock docker ps`.

### Создание и запуск репозитория

1. Создайте его. Репозитории по умолчанию зашифрованы:

   ```bash
   sudo renet repository create --name {uuid} --network-id {id} --size 2G
   ```

2. Добавьте `docker-compose.yml`, `Rediaccfile` и `.rediacc.json` в точку монтирования.
3. Запустите его:

   ```bash
   sudo renet repository up --name {uuid} --network-id {id} --password-stdin
   ```

## Советы

- Запускайте compose из каталога, где лежит `docker-compose.yml`.
- Никогда не меняйте назначения слотов в `.rediacc.json` после развёртывания.
- Используйте пути сокетов `/run/rediacc/...`, а не устаревшие `/var/run/`.
- Время от времени запускайте `renet prune --dry-run`, чтобы найти осиротевшие сети и IP-адреса.
- Перед рискованными изменениями делайте снимок резервной копии (`rdc backup snapshot`).
- Потеря пароля репозитория означает потерю его данных.

## Связанные материалы

- [Справочник по серверу: команды](/ru/docs/server-reference-commands)
- [Справочник по серверу: хранилище](/ru/docs/server-reference-storage)
- [Сеть](/ru/docs/networking)
- [Hub](/ru/docs/hub)
