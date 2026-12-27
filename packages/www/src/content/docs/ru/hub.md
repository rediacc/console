---
title: "Hub"
description: "Выделите каждому пользователю изолированную среду с аутентификацией и собственным Docker daemon: запуск по требованию, удаление в простое, а рабочая область сохраняется."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14
language: ru
sourceHash: "8c1e52ffb2d03e7e"
sourceCommit: "9cebff837d5360aba50bc00c0bc44c2db97a84df"
---

# Hub

Hub предоставляет каждому пользователю контейнерную среду за входом через OAuth2. Пользователь открывает один URL, проходит аутентификацию у любого провайдера OAuth2 и попадает в личный контейнер. Контейнеры запускаются по требованию, у каждого пользователя свой изолированный Docker daemon, а простаивающий контейнер удаляется, при этом его рабочая область сохраняется.

Hub целиком настраивается метками одного сервиса в `docker-compose.yml` репозитория. Он работает как сервис на хосте и устанавливается на машине с помощью `sudo renet hub install`, команды агента Rediacc на машине.

## Принцип работы

1. Пользователь открывает `code.example.com` или любой другой настроенный префикс.
2. Если cookie сессии нет, Hub перенаправляет на провайдера OAuth2.
3. После входа Hub находит контейнер пользователя. Если его нет, Hub создаёт отдельный Docker daemon и запускает контейнер.
4. Запросы проксируются в этот контейнер.
5. По истечении тайм-аута простоя контейнер удаляется, а daemon пользователя останавливается, чтобы освободить память. Рабочая область и домашний каталог сохраняются. При следующем посещении создаётся новый контейнер. Файлы в рабочей области и в домашнем каталоге на месте. А запущенных программ, терминальных сессий и всего, что было установлено в других местах контейнера, уже нет.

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

2. Пропишите настройки OAuth2 и `HUB_DOMAIN` в `hub/.env` (см. [OAuth для Hub](/ru/docs/hub-oauth)). Там же задайте `HUB_ALLOWED_GROUPS`: группы, участникам которых разрешён вход, через запятую. Без этого Hub отклоняет любой вход.
3. Один раз запустите репозиторий командой `rdc repo up`. Затем установите на машине сервис хоста от имени root. Выполняйте команду в папке с файлом compose, потому что оттуда она читает настройки репозитория:

   ```bash
   cd <folder of docker-compose.yml>
   sudo env DOCKER_SOCKET="$DOCKER_SOCKET" REDIACC_NETWORK_ID="$REDIACC_NETWORK_ID" REDIACC_WORKING_DIR="$REDIACC_WORKING_DIR" renet hub install docker-compose.yml
   ```

   `sudo env` передаёт настройки, которые уже есть в оболочке, потому что один `sudo` их отбрасывает. Если не хватает настройки, без которой Hub не может запуститься, команда называет её и ничего не записывает. Иначе она также запускает Hub.

## Команды

| Команда | Назначение |
|---|---|
| `sudo renet hub install <compose-file>` | Создать сервис хоста для сервисов с `install_as=systemd` |
| `sudo renet hub uninstall <compose-file>` | Удалить сервис. Каталоги данных пользователей сохраняются. |
| `sudo renet hub gc <workspace-dir>` | Удалить заброшенные каталоги данных пользователей (`--max-age`, `--dry-run`) |
| `sudo renet hub status` | Статус всех контейнеров в JSON |
| `sudo renet hub stop <username>` | Остановить контейнер одного пользователя |
| `sudo renet hub signout <username>` | Сразу вывести одного пользователя из системы. `--all` вместо имени пользователя выводит всех. |

## Флаги запуска

| Флаг | По умолчанию | Значение |
|---|---|---|
| `--idle-timeout` | `30m` | Удалять контейнеры, простаивающие дольше этого времени. Их рабочая область и домашний каталог сохраняются. |
| `--max-containers` | `30` | Максимум одновременно работающих контейнеров |
| `--checkpoint` | выкл. | В этой версии не действует: простаивающий контейнер удаляется, а его рабочая область сохраняется |
| `--container-image` | `ghcr.io/rediacc/devcontainer:latest` | Образ, если ни одна метка его не задаёт |
| `--port` | `7112` | Порт, который слушает Hub |

## Связанные материалы

- [Конфигурация Hub](/ru/docs/hub-configuration): шаблоны, лимиты, хуки и режимы
- [OAuth для Hub](/ru/docs/hub-oauth): настройка провайдера
- [Эксплуатация Hub](/ru/docs/hub-operations): панель, журнал аудита и очистка
- [Сеть](/ru/docs/networking)
- [Среды разработки](/ru/docs/development-environments)
