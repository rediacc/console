---
title: "Hub"
description: "Дайте на всеки потребител изолирана контейнерна среда с удостоверен достъп и собствен Docker демон, стартирана при поискване и премахвана при бездействие, докато работното пространство остава."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14
language: bg
sourceHash: "8c1e52ffb2d03e7e"
sourceCommit: "cb59141ddcf8bcec46738b87c27e23d7fe82c037"
---

# Hub

Hub предоставя на всеки потребител контейнерна среда зад вход с OAuth2. Потребителите отварят един URL адрес, удостоверяват се при който и да е OAuth2 доставчик и попадат в личен контейнер. Контейнерите се стартират при поискване, всеки потребител получава изолиран Docker демон, а бездействащ контейнер се премахва, докато работното му пространство остава.

Hub се конфигурира изцяло чрез етикети на една услуга в `docker-compose.yml` на хранилище. Той работи като услуга на хоста и се инсталира на машината със `sudo renet hub install`, команда на агента на Rediacc на машината.

## Как работи

1. Потребител отваря `code.example.com` или друг конфигуриран префикс.
2. Без сесийна бисквитка Hub пренасочва към OAuth2 доставчика.
3. След влизането Hub търси контейнера на потребителя. Ако няма такъв, създава отделен Docker демон и стартира контейнера.
4. Заявките се препращат към този контейнер.
5. След изтичане на времето за бездействие контейнерът се премахва и демонът на потребителя спира, за да освободи памет. Работното пространство и домашната папка остават. Следващото посещение създава нов контейнер. Файловете в работното пространство и в домашната папка са там. Работещите програми, терминалните сесии и всичко, инсталирано другаде в контейнера, вече ги няма.

## Настройване на Hub

1. Добавете услугата Hub към `docker-compose.yml` на хранилището. Етикетът `rediacc.install_as=systemd` я изпълнява като услуга на хоста, което се изисква за отделните демони на потребителите:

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

   Всеки маршрут се нуждае от собствен Traefik рутер, който сочи към порта на Hub, 7112.

2. Поставете настройките за OAuth2 и `HUB_DOMAIN` в `hub/.env` (вижте [Hub OAuth](/bg/docs/hub-oauth)). Там посочете в `HUB_ALLOWED_GROUPS` и групите, чиито членове могат да влизат, разделени със запетаи: без това Hub отказва всяко влизане.
3. Стартирайте хранилището веднъж с `rdc repo up`. След това инсталирайте услугата на хоста на машината, като root. Изпълнете командата в папката на compose файла, защото тя чете настройките на хранилището оттам:

   ```bash
   cd <folder of docker-compose.yml>
   sudo env DOCKER_SOCKET="$DOCKER_SOCKET" REDIACC_NETWORK_ID="$REDIACC_NETWORK_ID" REDIACC_WORKING_DIR="$REDIACC_WORKING_DIR" renet hub install docker-compose.yml
   ```

   `sudo env` пренася настройките, които shell вече има, защото самият `sudo` ги изпуска. Когато липсва настройка, без която Hub не може да стартира, командата я посочва и не записва нищо. В противен случай тя и стартира Hub.

## Команди

| Команда | Предназначение |
|---|---|
| `sudo renet hub install <compose-file>` | Създаване на услугата на хоста за услугите с `install_as=systemd` |
| `sudo renet hub uninstall <compose-file>` | Премахване на услугата. Data-root директориите на потребителите се запазват. |
| `sudo renet hub gc <workspace-dir>` | Премахване на изоставените потребителски data-root директории (`--max-age`, `--dry-run`) |
| `sudo renet hub status` | Статус на всички контейнери в JSON |
| `sudo renet hub stop <username>` | Спиране на контейнера на един потребител |
| `sudo renet hub signout <username>` | Незабавно прекратяване на влизането на един потребител. `--all` вместо потребителското име прекратява всички влизания. |

## Флагове при стартиране

| Флаг | По подразбиране | Значение |
|---|---|---|
| `--idle-timeout` | `30m` | Премахване на контейнерите, бездействащи по-дълго от това. Работното им пространство и домашната им папка остават. |
| `--max-containers` | `30` | Най-голям брой едновременни контейнери |
| `--checkpoint` | изключен | Няма ефект в тази версия: бездействащ контейнер се премахва и работното му пространство остава |
| `--container-image` | `ghcr.io/rediacc/devcontainer:latest` | Образ, който се използва, когато никой етикет не задава такъв |
| `--port` | `7112` | Порт, на който слуша Hub |

## Свързани теми

- [Конфигурация на Hub](/bg/docs/hub-configuration): шаблони, ограничения, куки и режими
- [Hub OAuth](/bg/docs/hub-oauth): настройване на доставчика
- [Поддръжка на Hub](/bg/docs/hub-operations): табло, одитен дневник и почистване
- [Мрежа](/bg/docs/networking)
- [Среди за разработка](/bg/docs/development-environments)
