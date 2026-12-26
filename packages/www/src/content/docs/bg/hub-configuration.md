---
title: "Конфигурация на Hub"
description: "Настройте средите на Hub с етикети: маршрути, шаблони за контейнери, Docker за всеки потребител, ограничения, куки, контролни точки и временен режим."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: bg
sourceHash: "9f048aa92252b14f"
---

# Конфигурация на Hub

Цялото поведение на Hub се задава с етикети на услугата Hub. Тайните трябва да са в `hub/.env`, никога в етикети. За инсталацията вижте [Hub](/bg/docs/hub).

## Маршрути

`rediacc.hub.route.<prefix>=<port>` насочва `<prefix>.<domain>` към порт в контейнера на потребителя.

```yaml
labels:
  - "rediacc.hub.route.code=8080"      # code.example.com -> :8080
  - "rediacc.hub.route.term=7681"      # term.example.com -> :7681
```

За всеки префикс е нужен и маршрутизатор на Traefik, който сочи към порта на Hub.

## Шаблон за контейнер

| Етикет | Значение | По подразбиране |
|---|---|---|
| `rediacc.hub.image` | Образ на контейнера | Флагът `--container-image` |
| `rediacc.hub.command` | Команда при стартиране, съвместима с `bash -c` | няма |
| `rediacc.hub.user` | Потребител в контейнера, препоръчва се не root | `vscode` |
| `rediacc.hub.workspace` | Точка на монтиране на работното пространство | `/workspace` |
| `rediacc.hub.shm_size` | Споделена памет в байтове | 1 GB |
| `rediacc.hub.docker` | `per-user` дава на всеки потребител отделен Docker демон | няма |

Командата може да използва `__SERVICE_IP__` (или `${SERVICE_IP}`) за адреса на самия контейнер. Формата с `__` избягва преждевременното разгръщане от compose.

## Docker за всеки потребител

С `rediacc.hub.docker=per-user` всеки потребител получава отделен `dockerd`, достъпен като `/var/run/docker.sock` в неговия контейнер. Потребителите изпълняват `docker build` и `docker run` без привилегировани контейнери и без Docker-in-Docker и не виждат контейнерите и образите на другите. Директорията с данни се запазва между сесиите, така че кешираните образи преживяват контролните точки при бездействие.

## Ограничения

| Етикет | Пример | Важи за |
|---|---|---|
| `rediacc.hub.limits.cpu` | `200%` (2 ядра) | Контейнера и демона на потребителя |
| `rediacc.hub.limits.memory` | `8G` | Контейнера и демона на потребителя |

## Няколко шаблона

Потребителите избират шаблон при влизане с `https://code.example.com/_hub/login?template=python`. Смяната на шаблона при следващо влизане изгражда контейнера наново. Шаблоните се дефинират с `rediacc.hub.templates.<name>.<field>`, където полетата са `image`, `command` и `user`. `rediacc.hub.template` посочва шаблона по подразбиране.

```yaml
labels:
  - "rediacc.hub.template=lite"
  - "rediacc.hub.templates.lite.image=ghcr.io/org/devcontainer:lite"
  - "rediacc.hub.templates.lite.command=exec openvscode-server --host __SERVICE_IP__ --port 8080"
  - "rediacc.hub.templates.python.image=python:3.12-slim"
  - "rediacc.hub.templates.python.command=pip install jupyterlab && exec jupyter lab --ip=__SERVICE_IP__ --port=8888"
```

Плоските етикети `rediacc.hub.image` и `rediacc.hub.command` дефинират неявния шаблон по подразбиране.

## Куки на жизнения цикъл

Куките се изпълняват в контейнера като потребителя на контейнера.

| Етикет | Изпълнява се |
|---|---|
| `rediacc.hub.hook.on_create` | След първото създаване на контейнера |
| `rediacc.hub.hook.checkpoint.pre_dump` | Преди контролна точка, за да спре процеси, които не могат да влязат в контролна точка (X сървър, dbus) |
| `rediacc.hub.hook.checkpoint.post_restore` | След възстановяване, за да ги стартира отново |

## Контролни точки и бездействие

Стартирайте Hub с `--checkpoint` и ненулев `--idle-timeout`. Тогава за бездействащите контейнери се прави контролна точка и демонът на потребителя спира. При следващото влизане отворените файлове, процесите и терминалните сесии се възстановяват за секунди. След три поредни неуспешни контролни точки за даден потребител Hub преминава към спиране и повторно създаване на неговия контейнер. С `--idle-timeout=0` контейнерите работят без ограничение във времето.

## Временен режим

`rediacc.hub.mode=ephemeral` дава чиста среда при всяко влизане, за демонстрации, обучения или CI. Работното пространство е в RAM паметта, а контейнерът се премахва при спиране. Режимът по подразбиране, `persistent`, запазва работното пространство.

## Свързани теми

- [Hub](/bg/docs/hub)
- [Hub OAuth](/bg/docs/hub-oauth)
- [Поддръжка на Hub](/bg/docs/hub-operations)
