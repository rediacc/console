---
title: "Устранение неполадок: Docker"
description: "Что делать, если контейнеры попали не в тот Docker daemon, у контейнеров нет сети или daemon репозитория не стартует после обновления renet."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.2
language: ru
sourceHash: "5e8d35334da1d780"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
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

У контейнера, запущенного обычным `docker run` в оболочке репозитория, нет маршрутизируемой сети, поэтому `apt update`, `pip install` и `curl` не проходят на этапе DNS. Так задумано: репозитории изолированы друг от друга, а сервисы используют сеть хоста через `renet compose`. Для разового контейнера добавьте `--network host`:

```bash
docker run --rm --network host -it ubuntu bash
```

Для рабочих сервисов используйте Rediaccfile ([Сервисы](/ru/docs/services)).

## Daemon не стартует после обновления renet

Конфигурация Docker репозитория создаётся заново при каждом запуске, поэтому миграция не нужна. Перезапустите службу daemon на машине, а если сбой остался, прочитайте журнал:

```bash
sudo systemctl restart rediacc-docker-<network-id>
sudo journalctl -u rediacc-docker-<network-id> --no-pager -n 50
```

Идентификатор сети показывает `rdc repo status my-app@server-1`.

## Связанные материалы

- [Устранение неполадок](/ru/docs/troubleshooting)
- [Сервисы](/ru/docs/services)
