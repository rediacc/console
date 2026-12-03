---
title: "Справочник по серверу: команды"
description: "Команды renet для репозиториев, compose, daemon, прокси, статуса, контрольных точек и обслуживания на сервере."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3.1
language: ru
sourceHash: "c5377af213da0ba6"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Справочник по серверу: команды

`renet` это серверный бинарный файл, которому нужен root (`sudo`). У большинства задач есть эквивалент `rdc`, который сам обрабатывает учётные данные и определение машины, и с рабочей станции лучше использовать его. Запустите `renet <command> --help`, чтобы увидеть все флаги. О структуре и сценариях читайте в разделе [Справочник по серверу](/ru/docs/server-reference).

## Репозитории

| Задача | Команда |
|---|---|
| Список | `renet repository list` |
| Подробности | `renet repository status --name {uuid}` |
| Создание | `renet repository create --name {uuid} --network-id {id} --size 2G` |
| Запуск (монтирование, затем `up()`) | `renet repository up --name {uuid} --network-id {id} --password-stdin` |
| Остановка (`down()`) | `renet repository down --name {uuid} --network-id {id}` |
| Форк (мгновенный, с копированием при записи) | `renet repository fork --name {uuid} --tag {tag}` |
| Рост во время работы | `renet repository expand --name {uuid} --size 4G` |
| Удаление со всеми данными | `renet repository delete --name {uuid} --network-id {id}` |

## Compose и Docker

```bash
sudo renet compose -- up -d
sudo renet compose -- logs -f
sudo renet docker --network-id {id} -- ps
sudo renet docker --network-id {id} -- logs -f {container}
```

Запускайте compose из каталога, содержащего `docker-compose.yml`.

## Статус

```bash
renet ps                      # overall status
renet list all                # system, containers and repositories
renet list containers         # containers across all daemons
renet list repositories       # status and disk usage
renet ips --network-id {id}   # IP allocations of one network
```

## Daemon

У каждого репозитория свой Docker daemon:

```bash
renet daemon status --network-id {id}
renet daemon start  --network-id {id}
renet daemon stop   --network-id {id}
renet daemon logs   --network-id {id}
```

## Прокси

```bash
renet proxy status      # proxy and router health
renet proxy routes      # configured routes
renet proxy refresh     # re-read routes from running containers
renet proxy up          # start (and `down` to stop)
renet proxy logs
```

Маршруты берутся из меток контейнеров. См. [Сеть](/ru/docs/networking).

## Контрольные точки

Контрольные точки сохраняют состояние работающих контейнеров (CRIU):

```bash
renet checkpoint create   --network-id {id}
renet checkpoint restore  --network-id {id}
renet checkpoint validate --network-id {id}
```

## Резервные копии

Вместо команд `renet backup` используйте `rdc backup snapshot` и `rdc repo push` или `rdc repo pull`: они сами обрабатывают учётные данные и определение машины. См. [Резервное копирование и восстановление](/ru/docs/backup-restore).

## Обслуживание

```bash
renet prune --dry-run       # preview orphaned networks and IPs
renet prune                 # remove them
renet datastore status      # datastore health
renet datastore validate    # filesystem integrity check
renet datastore expand      # grow the datastore online
```

## Песочница файловой системы

Сессии SSH в репозиторий выполняются внутри песочницы файловой системы Landlock. `renet sandbox-exec --detect` сообщает, поддерживает ли её ядро.

## Hub

`renet hub` устанавливает и обслуживает персональные среды. См. [Hub](/ru/docs/hub).

## Связанные материалы

- [Справочник по серверу](/ru/docs/server-reference)
- [Справочник по серверу: хранилище](/ru/docs/server-reference-storage)
- [rdc и renet](/ru/docs/rdc-vs-renet)
