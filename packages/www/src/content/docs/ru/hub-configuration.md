---
title: "Конфигурация Hub"
description: "Настройка сред Hub метками: маршруты, шаблоны контейнеров, персональный Docker, лимиты, хуки, тайм-аут простоя и эфемерный режим."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: ru
sourceHash: "612072087601eda5"
sourceCommit: "cb59141ddcf8bcec46738b87c27e23d7fe82c037"
---

# Конфигурация Hub

Всё поведение Hub задаётся метками сервиса Hub. Секреты хранятся в `hub/.env`, но никогда не в метках. Об установке читайте в разделе [Hub](/ru/docs/hub).

## Маршруты

`rediacc.hub.route.<prefix>=<port>` сопоставляет `<prefix>.<domain>` с портом контейнера пользователя.

```yaml
labels:
  - "rediacc.hub.route.code=8080"      # code.example.com -> :8080
  - "rediacc.hub.route.term=7681"      # term.example.com -> :7681
```

Для каждого префикса также нужен роутер Traefik, указывающий на порт Hub.

## Шаблон контейнера

| Метка | Значение | По умолчанию |
|---|---|---|
| `rediacc.hub.image` | Образ контейнера | флаг `--container-image` |
| `rediacc.hub.command` | Команда запуска, совместимая с `bash -c` | нет |
| `rediacc.hub.user` | Пользователь в контейнере, лучше не root | `vscode` |
| `rediacc.hub.workspace` | Точка монтирования рабочей области | `/workspace` |
| `rediacc.hub.shm_size` | Общая память в байтах | 1 ГБ |
| `rediacc.hub.docker` | `per-user` выдаёт каждому пользователю отдельный Docker daemon | нет |

В команде можно использовать `__SERVICE_IP__` (или `${SERVICE_IP}`) для собственного адреса контейнера. Форма с `__` защищает от преждевременной подстановки в compose.

## Персональный Docker

При `rediacc.hub.docker=per-user` каждый пользователь получает отдельный `dockerd`, доступный в его контейнере как `/var/run/docker.sock`. Пользователи выполняют `docker build` и `docker run` без привилегированных контейнеров и Docker-in-Docker и не видят чужие контейнеры и образы. Каталог данных сохраняется между сессиями, поэтому кэшированные образы остаются на месте и после тайм-аута простоя.

## Лимиты

| Метка | Пример | Применяется к |
|---|---|---|
| `rediacc.hub.limits.cpu` | `200%` (2 ядра) | Контейнеру и daemon пользователя |
| `rediacc.hub.limits.memory` | `8G` | Контейнеру и daemon пользователя |

## Несколько шаблонов

Пользователь выбирает шаблон при входе: `https://code.example.com/_hub/login?template=python`. Если при следующем входе шаблон изменится, контейнер пересоздаётся. Шаблоны задаются через `rediacc.hub.templates.<name>.<field>`, где поля: `image`, `command` и `user`. Метка `rediacc.hub.template` называет шаблон по умолчанию.

```yaml
labels:
  - "rediacc.hub.template=lite"
  - "rediacc.hub.templates.lite.image=ghcr.io/org/devcontainer:lite"
  - "rediacc.hub.templates.lite.command=exec openvscode-server --host __SERVICE_IP__ --port 8080"
  - "rediacc.hub.templates.python.image=python:3.12-slim"
  - "rediacc.hub.templates.python.command=pip install jupyterlab && exec jupyter lab --ip=__SERVICE_IP__ --port=8888"
```

Обычные метки `rediacc.hub.image` и `rediacc.hub.command` определяют неявный шаблон по умолчанию.

## Хуки жизненного цикла

Хуки выполняются в контейнере от имени пользователя контейнера.

| Метка | Когда выполняется |
|---|---|
| `rediacc.hub.hook.on_create` | После создания контейнера, в том числе после тайм-аута простоя |
| `rediacc.hub.hook.checkpoint.pre_dump` | В этой версии не вызывается |
| `rediacc.hub.hook.checkpoint.post_restore` | В этой версии не вызывается |

## Тайм-аут простоя

Когда контейнер простаивает дольше `--idle-timeout`, Hub удаляет его и останавливает daemon пользователя. Рабочая область и домашний каталог сохраняются, кроме эфемерного режима. При следующем посещении создаётся новый контейнер. Файлы в рабочей области и в домашнем каталоге на месте. А запущенных программ, терминальных сессий и всего, что было установлено в других местах контейнера, уже нет. `--idle-timeout=0` оставляет контейнеры работать бессрочно.

`--checkpoint` и метка `rediacc.hub.checkpoint` в этой версии не действуют.

## Эфемерный режим

`rediacc.hub.mode=ephemeral` даёт чистую среду с каждым новым контейнером: для демонстраций, обучения или CI. Рабочая область размещается в ОЗУ, постоянного домашнего каталога нет, и все файлы исчезают вместе с контейнером. Режим по умолчанию, `persistent`, сохраняет рабочую область и домашний каталог.

## Связанные материалы

- [Hub](/ru/docs/hub)
- [OAuth для Hub](/ru/docs/hub-oauth)
- [Эксплуатация Hub](/ru/docs/hub-operations)
