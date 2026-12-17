---
title: "Устранение неполадок: Docker"
description: "Что делать, если контейнеры попали не в тот Docker daemon, у контейнеров нет сети или daemon репозитория не стартует после обновления агента Rediacc."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.2
language: ru
sourceHash: "3f094d0af9f90c95"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Устранение неполадок: Docker

Каждый репозиторий запускает собственный Docker daemon, изолированный от хоста и от других репозиториев. Большинство неожиданностей с Docker связано с обращением не к тому daemon или с этой изоляцией.

## Команды Docker обращаются не к тому daemon

У каждого репозитория свой Docker daemon. Выполняйте команды Docker через оболочку репозитория: она выбирает нужный daemon.

```bash
rdc term connect my-app@server-1 -c "docker ps"
```

Контейнеры, которые появились в собственном Docker хоста, обычно запущены через `sudo docker` в Rediaccfile. `sudo` сбрасывает переменные окружения, выбирающие daemon репозитория, и Rediacc блокирует такой вызов. Уберите `sudo`: функции Rediaccfile и так выполняются с нужными привилегиями.

## Нет сети внутри `docker run`

У контейнера, запущенного обычным `docker run` в оболочке репозитория, нет маршрутизируемой сети, поэтому `apt update`, `pip install` и `curl` не проходят на этапе DNS. Так задумано: репозитории изолированы друг от друга, а сервисы, запущенные через `renet compose`, получают собственные адреса. Для разового контейнера добавьте `--network host`:

```bash
docker run --rm --network host -it ubuntu bash
```

Для рабочих сервисов используйте Rediaccfile ([Сервисы](/ru/docs/services)).

## Daemon не стартует после обновления renet

Конфигурация Docker репозитория собирается заново при каждом запуске, поэтому миграция не нужна. Перезапустите daemon репозиториев на установленной версии, по одному репозиторию за раз. При этом перезапускаются контейнеры каждого репозитория:

```bash
rdc machine restart-services server-1 --include-docker
```

Если один репозиторий всё ещё не стартует, остановите и запустите его, а затем прочитайте замечания машины:

```bash
rdc repo down my-app -m server-1
rdc repo up my-app -m server-1
rdc machine health server-1
```

## Связанные материалы

- [Устранение неполадок](/ru/docs/troubleshooting)
- [Сервисы](/ru/docs/services)
