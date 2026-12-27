---
title: "Konfiguracja Hub"
description: "Konfiguruj środowiska Hub za pomocą etykiet: trasy, szablony kontenerów, Docker dla każdego użytkownika, limity, haki, limit bezczynności i tryb efemeryczny."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: pl
sourceHash: "612072087601eda5"
sourceCommit: "cb59141ddcf8bcec46738b87c27e23d7fe82c037"
---

# Konfiguracja Hub

Całe zachowanie Hub ustawia się etykietami usługi Hub. Sekrety umieszczaj w `hub/.env`, nigdy w etykietach. Instalację opisuje strona [Hub](/pl/docs/hub).

## Trasy

`rediacc.hub.route.<prefix>=<port>` mapuje `<prefix>.<domain>` na port w kontenerze użytkownika.

```yaml
labels:
  - "rediacc.hub.route.code=8080"      # code.example.com -> :8080
  - "rediacc.hub.route.term=7681"      # term.example.com -> :7681
```

Każdy prefiks wymaga też routera Traefik, który wskazuje na port Hub.

## Szablon kontenera

| Etykieta | Znaczenie | Wartość domyślna |
|---|---|---|
| `rediacc.hub.image` | Obraz kontenera | opcja `--container-image` |
| `rediacc.hub.command` | Polecenie startowe, zgodne z `bash -c` | brak |
| `rediacc.hub.user` | Użytkownik kontenera, zalecany inny niż root | `vscode` |
| `rediacc.hub.workspace` | Punkt montowania przestrzeni roboczej | `/workspace` |
| `rediacc.hub.shm_size` | Pamięć współdzielona w bajtach | 1 GB |
| `rediacc.hub.docker` | `per-user` daje każdemu użytkownikowi osobny demon Docker | brak |

W poleceniu można użyć `__SERVICE_IP__` (lub `${SERVICE_IP}`) jako adresu samego kontenera. Forma z `__` zapobiega przedwczesnemu rozwinięciu przez compose.

## Docker dla każdego użytkownika

Przy `rediacc.hub.docker=per-user` każdy użytkownik dostaje osobny `dockerd`, dostępny w jego kontenerze jako `/var/run/docker.sock`. Użytkownicy uruchamiają `docker build` i `docker run` bez uprzywilejowanych kontenerów i bez Docker-in-Docker i nie widzą kontenerów ani obrazów innych użytkowników. Katalog danych (data-root) zachowuje się między sesjami, więc obrazy z pamięci podręcznej są nadal dostępne po upływie limitu bezczynności.

## Limity

| Etykieta | Przykład | Dotyczy |
|---|---|---|
| `rediacc.hub.limits.cpu` | `200%` (2 rdzenie) | Kontenera i demona użytkownika |
| `rediacc.hub.limits.memory` | `8G` | Kontenera i demona użytkownika |

## Wiele szablonów

Użytkownicy wybierają szablon przy logowaniu przez `https://code.example.com/_hub/login?template=python`. Zmiana szablonu przy późniejszym logowaniu przebudowuje kontener. Szablony definiuje się jako `rediacc.hub.templates.<name>.<field>`, gdzie polami są `image`, `command` i `user`. `rediacc.hub.template` wskazuje szablon domyślny.

```yaml
labels:
  - "rediacc.hub.template=lite"
  - "rediacc.hub.templates.lite.image=ghcr.io/org/devcontainer:lite"
  - "rediacc.hub.templates.lite.command=exec openvscode-server --host __SERVICE_IP__ --port 8080"
  - "rediacc.hub.templates.python.image=python:3.12-slim"
  - "rediacc.hub.templates.python.command=pip install jupyterlab && exec jupyter lab --ip=__SERVICE_IP__ --port=8888"
```

Płaskie etykiety `rediacc.hub.image` i `rediacc.hub.command` definiują niejawny szablon domyślny.

## Haki cyklu życia

Haki działają w kontenerze jako użytkownik kontenera.

| Etykieta | Kiedy się uruchamia |
|---|---|
| `rediacc.hub.hook.on_create` | Po utworzeniu kontenera, także po upływie limitu bezczynności |
| `rediacc.hub.hook.checkpoint.pre_dump` | Nie jest wywoływany w tej wersji |
| `rediacc.hub.hook.checkpoint.post_restore` | Nie jest wywoływany w tej wersji |

## Limit bezczynności

Gdy kontener jest bezczynny dłużej niż `--idle-timeout`, Hub go usuwa i zatrzymuje demona użytkownika. Przestrzeń robocza i katalog domowy pozostają, z wyjątkiem trybu efemerycznego. Następne wejście na stronę tworzy nowy kontener. Pliki w przestrzeni roboczej i w katalogu domowym są na miejscu. Uruchomionych programów, sesji terminala i wszystkiego, co zainstalowano w innym miejscu kontenera, już nie ma. `--idle-timeout=0` utrzymuje kontenery uruchomione bezterminowo.

`--checkpoint` i etykieta `rediacc.hub.checkpoint` nie mają efektu w tej wersji.

## Tryb efemeryczny

`rediacc.hub.mode=ephemeral` daje czyste środowisko z każdym nowym kontenerem, do demonstracji, szkoleń lub CI. Przestrzeń robocza znajduje się w pamięci RAM, nie ma trwałego katalogu domowego, a wszystkie pliki znikają razem z kontenerem. Domyślny tryb `persistent` zachowuje przestrzeń roboczą i katalog domowy.

## Powiązane

- [Hub](/pl/docs/hub)
- [OAuth w Hub](/pl/docs/hub-oauth)
- [Obsługa Hub](/pl/docs/hub-operations)
