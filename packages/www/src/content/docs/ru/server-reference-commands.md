---
title: "Справочник по серверу: команды"
description: "Команды rdc для репозиториев, compose, daemon, прокси, статуса, контрольных точек и обслуживания на сервере, а также несколько команд, которые выполняются на самом сервере."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3.1
language: ru
sourceHash: "7cddf6671a5237c9"
sourceCommit: "e09780fa8ef5736dee6aef61de4e8dffdab3ef64"
---

# Справочник по серверу: команды

У каждой серверной задачи есть команда `rdc`, которая запускается с рабочей станции, сама обрабатывает учётные данные и определяет машину. Несколько команд выполняются на самом сервере: внутри Rediaccfile или в оболочке root, открытой через `rdc term connect`. Запустите любую команду с `--help`, чтобы увидеть все флаги. О сценариях читайте в разделе [Справочник по серверу](/ru/docs/server-reference).

## Репозитории

| Задача | Команда |
|---|---|
| Список | `rdc repo list -m server-1` |
| Подробности | `rdc repo status my-app` |
| Создание | `rdc repo create my-app -m server-1 --size 2G` |
| Запуск (монтирование, затем `up()`) | `rdc repo up my-app` |
| Остановка (`down()`) | `rdc repo down my-app` |
| Форк (готов за секунды при любом размере) | `rdc repo fork my-app --tag {tag}` |
| Рост во время работы | `rdc repo expand my-app --size 4G` |
| Удаление со всеми данными | `rdc repo delete my-app` |

## Compose и Docker

Внутри Rediaccfile функции `up()` и `down()` запускают и останавливают сервисы через `renet compose`, команду агента Rediacc на сервере:

```bash
renet compose -- up -d
renet compose -- down
```

С рабочей станции читайте журналы и выполняйте команды в контейнере через `rdc`:

```bash
rdc repo logs my-app -c {container}
rdc repo exec my-app -c {container} -- ps aux
```

Запускайте compose из каталога, содержащего `docker-compose.yml`.

## Статус

```bash
rdc machine status server-1        # system, repositories, containers and services
rdc repo list -m server-1          # repositories with status and disk usage
rdc repo status my-app             # one repository: mount, daemon, containers, disk
```

## Daemon

У каждого репозитория свой Docker daemon, который запускается и останавливается вместе с репозиторием:

```bash
rdc repo status my-app             # is the daemon running
rdc repo health my-app             # run the repository's health checks
rdc repo repair my-app             # run its repair steps, then check again
```

## Прокси

```bash
rdc machine infra show server-1    # proxy, DNS and certificate configuration
rdc machine infra push server-1    # apply it to the machine
```

На сервере `sudo renet proxy status`, `sudo renet proxy routes` и `sudo renet proxy health` показывают состояние прокси, его маршруты и их работоспособность. Маршруты берутся из меток контейнеров. См. [Сеть](/ru/docs/networking).

## Контрольные точки

Контрольная точка сохраняет состояние работающих контейнеров, чтобы форк или восстановление могли продолжить их с того же места. Создайте её при форке:

```bash
rdc repo fork my-app --tag {tag} --checkpoint
```

Форк возобновляет сохранённые процессы при первом `rdc repo up`. Образ памяти восстанавливается только в том случае, если с момента его создания на диске ничего не работало. Иначе приложение запускается со своего диска, и rdc об этом сообщает. См. [Правила живой миграции](/ru/docs/rules-of-rediacc-criu).

## Резервные копии

Используйте `rdc backup snapshot` и `rdc repo push` или `rdc repo pull`. Они сами обрабатывают учётные данные и определение машины. См. [Резервное копирование и восстановление](/ru/docs/backup-restore).

## Обслуживание

```bash
rdc machine prune server-1 --dry-run   # preview leftover resources
rdc machine prune server-1             # remove them
rdc datastore list server-1            # datastores on the machine
rdc datastore status <datastore>       # one datastore: usage, repositories, snapshots
rdc repo trim -m server-1              # return freed space to the datastore
rdc machine repair server-1            # run the safe fixes for health findings
```

## Песочница файловой системы

Сессии оболочки, открытые в репозитории через `rdc term connect my-app` или `rdc vscode connect my-app`, ограничены файлами этого репозитория. Ограничение применяет сервер, настраивать ничего не нужно.

## Hub

`renet hub` устанавливает и обслуживает персональные среды на сервере. См. [Hub](/ru/docs/hub).

## Связанные материалы

- [Справочник по серверу](/ru/docs/server-reference)
- [Справочник по серверу: хранилище](/ru/docs/server-reference-storage)
- [CLI и серверный агент](/ru/docs/cli-and-server-agent)
