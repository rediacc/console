---
title: "Hub"
description: "Выделите каждому пользователю изолированную среду с аутентификацией и собственным Docker daemon: запуск по требованию, контрольная точка в простое."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14
language: ru
sourceHash: "330b5c275cd533f4"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Hub

Hub предоставляет каждому пользователю контейнерную среду за входом через OAuth2. Пользователь открывает один URL, проходит аутентификацию у любого провайдера OAuth2 и попадает в личный контейнер. Контейнеры запускаются по требованию, у каждого пользователя свой изолированный Docker daemon, а простаивающие сессии сохраняются через CRIU и возобновляются за секунды.

Hub целиком настраивается метками одного сервиса в `docker-compose.yml` репозитория. Он работает как системный сервис хоста (systemd) и устанавливается командой `renet hub install`.

## Принцип работы

1. Пользователь открывает `code.example.com` или любой другой настроенный префикс.
2. Если cookie сессии нет, Hub перенаправляет на провайдера OAuth2.
3. После входа Hub находит контейнер пользователя. Если его нет, Hub создаёт отдельный Docker daemon и запускает контейнер.
4. Запросы проксируются в этот контейнер.
5. По истечении тайм-аута простоя контейнер сохраняется в контрольную точку, а daemon пользователя останавливается, чтобы освободить память. При следующем входе восстанавливаются оба.

## Настройка Hub

1. Добавьте сервис Hub в `docker-compose.yml` репозитория. Метка `rediacc.install_as=systemd` запускает его как сервис хоста, что необходимо для персональных daemon:

   ```yaml
   services:
     hub:
       env_file:
         - ./hub/.env
       command:
         - hub
         - start
         - --docker-socket=${DOCKER_SOCKET}
         - --network-id=${REDIACC_NETWORK_ID}
         - --base-domain=${HUB_DOMAIN}
         - --workspace-dir=${REDIACC_WORKING_DIR}/devbox/workspaces
         - --idle-timeout=30m
         - --checkpoint
       labels:
         - "rediacc.install_as=systemd"
         - "rediacc.hub.route.code=8080"
         - "rediacc.hub.image=ghcr.io/your-org/devcontainer:latest"
         - "rediacc.hub.command=exec openvscode-server --host __SERVICE_IP__ --port 8080"
         - "rediacc.hub.docker=per-user"
         - "traefik.http.routers.hub-code.rule=Host(`code.${HUB_DOMAIN}`)"
         - "traefik.http.routers.hub-code.entrypoints=websecure"
         - "traefik.http.routers.hub-code.tls.certresolver=letsencrypt"
         - "traefik.http.services.hub-code.loadbalancer.server.port=7112"
   ```

   Каждому маршруту нужен собственный роутер Traefik, указывающий на порт Hub, 7112.

2. Пропишите настройки OAuth2 в `hub/.env` (см. [OAuth для Hub](/ru/docs/hub-oauth)).
3. Один раз установите unit хоста от имени root:

   ```bash
   sudo renet hub install /path/to/docker-compose.yml
   systemctl daemon-reload && systemctl enable --now rediacc-hub
   ```

## Команды

| Команда | Назначение |
|---|---|
| `sudo renet hub install <compose-file>` | Создать сервис хоста для сервисов с `install_as=systemd` |
| `sudo renet hub uninstall <compose-file>` | Удалить сервис. Каталоги данных пользователей сохраняются. |
| `sudo renet hub gc <workspace-dir>` | Удалить заброшенные каталоги данных пользователей (`--max-age`, `--dry-run`) |
| `renet hub status` | Статус всех контейнеров в JSON |
| `renet hub stop <username>` | Остановить контейнер одного пользователя |

## Флаги запуска

| Флаг | По умолчанию | Значение |
|---|---|---|
| `--idle-timeout` | `30m` | Сохранять в контрольную точку или останавливать контейнеры, простаивающие дольше этого времени |
| `--max-containers` | `30` | Максимум одновременно работающих контейнеров |
| `--checkpoint` | выкл. | Сохранять простаивающие контейнеры через CRIU |
| `--container-image` | `ghcr.io/rediacc/devcontainer:latest` | Образ, если ни одна метка его не задаёт |
| `--port` | `7112` | Порт, который слушает Hub |

## Связанные материалы

- [Конфигурация Hub](/ru/docs/hub-configuration): шаблоны, лимиты, хуки и режимы
- [OAuth для Hub](/ru/docs/hub-oauth): настройка провайдера
- [Эксплуатация Hub](/ru/docs/hub-operations): панель, журнал аудита и очистка
- [Сеть](/ru/docs/networking)
- [Среды разработки](/ru/docs/development-environments)
