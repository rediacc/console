---
title: "Hub"
description: "Daj każdemu użytkownikowi uwierzytelnione, odizolowane środowisko kontenerowe z własnym demonem Docker, uruchamiane na żądanie i usuwane podczas bezczynności, przy czym przestrzeń robocza pozostaje."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14
language: pl
sourceHash: "8c1e52ffb2d03e7e"
sourceCommit: "9cebff837d5360aba50bc00c0bc44c2db97a84df"
---

# Hub

Hub zapewnia każdemu użytkownikowi osobne środowisko w kontenerze, dostępne po zalogowaniu przez OAuth2. Użytkownik otwiera jeden adres URL, loguje się u dowolnego dostawcy OAuth2 i trafia do własnego kontenera. Kontenery startują na żądanie, każdy użytkownik dostaje odizolowanego demona Docker, a bezczynny kontener jest usuwany, przy czym jego przestrzeń robocza pozostaje.

Hub konfiguruje się w całości etykietami jednej usługi w pliku `docker-compose.yml` repozytorium. Działa jako usługa na hoście, instalowana na maszynie przez `sudo renet hub install`, polecenie agenta Rediacc na maszynie.

## Jak to działa

1. Użytkownik otwiera `code.example.com` lub adres z innym skonfigurowanym prefiksem.
2. Bez pliku cookie sesji Hub przekierowuje do dostawcy OAuth2.
3. Po zalogowaniu Hub szuka kontenera użytkownika. Jeśli go nie ma, tworzy dedykowanego demona Docker i uruchamia kontener.
4. Żądania są przekazywane przez proxy do tego kontenera.
5. Po upływie limitu bezczynności kontener jest usuwany, a demon użytkownika zatrzymuje się, aby zwolnić pamięć. Przestrzeń robocza i katalog domowy pozostają. Następne wejście na stronę tworzy nowy kontener. Pliki w przestrzeni roboczej i w katalogu domowym są na miejscu. Uruchomionych programów, sesji terminala i wszystkiego, co zainstalowano w innym miejscu kontenera, już nie ma.

## Konfiguracja Hub

1. Dodaj usługę Hub do pliku `docker-compose.yml` repozytorium. Etykieta `rediacc.install_as=systemd` uruchamia ją jako usługę hosta, czego wymagają demony poszczególnych użytkowników:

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

   Każda trasa potrzebuje własnego routera Traefik wskazującego port Hub, 7112.

2. Umieść ustawienia OAuth2 i `HUB_DOMAIN` w `hub/.env` (zobacz [OAuth w Hub](/pl/docs/hub-oauth)). Ustaw tam również `HUB_ALLOWED_GROUPS` na grupy, których członkowie mogą się logować, rozdzielone przecinkami: bez tego Hub odrzuca każde logowanie.
3. Uruchom raz repozytorium poleceniem `rdc repo up`. Następnie zainstaluj na maszynie usługę hosta, jako root. Uruchom polecenie w folderze z plikiem compose, ponieważ stamtąd odczytuje ono ustawienia repozytorium:

   ```bash
   cd <folder of docker-compose.yml>
   sudo env DOCKER_SOCKET="$DOCKER_SOCKET" REDIACC_NETWORK_ID="$REDIACC_NETWORK_ID" REDIACC_WORKING_DIR="$REDIACC_WORKING_DIR" renet hub install docker-compose.yml
   ```

   `sudo env` zabiera ze sobą ustawienia, które powłoka już ma, ponieważ samo `sudo` je odrzuca. Gdy brakuje ustawienia, bez którego Hub nie może się uruchomić, polecenie podaje jego nazwę i niczego nie zapisuje. W przeciwnym razie uruchamia też Hub.

## Polecenia

| Polecenie | Przeznaczenie |
|---|---|
| `sudo renet hub install <compose-file>` | Tworzy usługę hosta dla usług z `install_as=systemd` |
| `sudo renet hub uninstall <compose-file>` | Usuwa usługę. Katalogi danych (data-root) użytkowników pozostają. |
| `sudo renet hub gc <workspace-dir>` | Usuwa porzucone katalogi danych użytkowników (`--max-age`, `--dry-run`) |
| `sudo renet hub status` | Stan wszystkich kontenerów w formacie JSON |
| `sudo renet hub stop <username>` | Zatrzymuje kontener jednego użytkownika |
| `sudo renet hub signout <username>` | Od razu wylogowuje jednego użytkownika. `--all` zamiast nazwy użytkownika wylogowuje wszystkich. |

## Opcje uruchomienia

| Opcja | Domyślnie | Znaczenie |
|---|---|---|
| `--idle-timeout` | `30m` | Usuwa kontenery bezczynne dłużej niż ten czas. Ich przestrzeń robocza i katalog domowy pozostają. |
| `--max-containers` | `30` | Maksymalna liczba jednoczesnych kontenerów |
| `--checkpoint` | wyłączone | Nie ma efektu w tej wersji: bezczynny kontener jest usuwany, a jego przestrzeń robocza pozostaje |
| `--container-image` | `ghcr.io/rediacc/devcontainer:latest` | Obraz używany, gdy żadna etykieta go nie określa |
| `--port` | `7112` | Port nasłuchu Hub |

## Powiązane

- [Konfiguracja Hub](/pl/docs/hub-configuration): szablony, limity, hooki i tryby
- [OAuth w Hub](/pl/docs/hub-oauth): konfiguracja dostawcy
- [Obsługa Hub](/pl/docs/hub-operations): pulpit, dziennik audytu i czyszczenie
- [Sieć](/pl/docs/networking)
- [Środowiska deweloperskie](/pl/docs/development-environments)
