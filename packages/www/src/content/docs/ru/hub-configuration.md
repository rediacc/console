---
title: "Конфигурация Hub"
description: "Настройка сред Hub метками: маршруты, шаблоны контейнеров, персональный Docker, лимиты, хуки, контрольные точки и эфемерный режим."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: ru
sourceHash: "9f048aa92252b14f"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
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

При `rediacc.hub.docker=per-user` каждый пользователь получает отдельный `dockerd`, доступный в его контейнере как `/var/run/docker.sock`. Пользователи выполняют `docker build` и `docker run` без привилегированных контейнеров и Docker-in-Docker и не видят чужие контейнеры и образы. Каталог данных сохраняется между сессиями, поэтому кэшированные образы переживают контрольные точки простоя.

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
| `rediacc.hub.hook.on_create` | После первого создания контейнера |
| `rediacc.hub.hook.checkpoint.pre_dump` | Перед контрольной точкой, чтобы остановить процессы, которые нельзя сохранить (X-сервер, dbus) |
| `rediacc.hub.hook.checkpoint.post_restore` | После восстановления, чтобы запустить их снова |

## Контрольная точка и тайм-аут простоя

Запустите Hub с `--checkpoint` и ненулевым `--idle-timeout`. Простаивающие контейнеры тогда сохраняются в контрольную точку, а daemon пользователя останавливается. При следующем входе открытые файлы, процессы и терминальные сессии восстанавливаются за секунды. После трёх подряд неудачных сохранений для пользователя Hub переходит к остановке и пересозданию его контейнера. `--idle-timeout=0` оставляет контейнеры работать бессрочно.

## Эфемерный режим

`rediacc.hub.mode=ephemeral` даёт чистую среду при каждом входе: для демонстраций, обучения или CI. Рабочая область размещается в ОЗУ, а контейнер при остановке удаляется. Режим по умолчанию, `persistent`, сохраняет рабочую область.

## Связанные материалы

- [Hub](/ru/docs/hub)
- [OAuth для Hub](/ru/docs/hub-oauth)
- [Эксплуатация Hub](/ru/docs/hub-operations)
