---
title: "Konfiguracja Hub"
description: "Konfiguruj środowiska Hub za pomocą etykiet: trasy, szablony kontenerów, Docker dla każdego użytkownika, limity, haki, punkty kontrolne i tryb efemeryczny."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: pl
sourceHash: "9f048aa92252b14f"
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

Przy `rediacc.hub.docker=per-user` każdy użytkownik dostaje osobny `dockerd`, dostępny w jego kontenerze jako `/var/run/docker.sock`. Użytkownicy uruchamiają `docker build` i `docker run` bez uprzywilejowanych kontenerów i bez Docker-in-Docker i nie widzą kontenerów ani obrazów innych użytkowników. Katalog danych (data-root) zachowuje się między sesjami, więc obrazy z pamięci podręcznej przetrwają punkty kontrolne wykonywane po bezczynności.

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
| `rediacc.hub.hook.on_create` | Po pierwszym utworzeniu kontenera |
| `rediacc.hub.hook.checkpoint.pre_dump` | Przed punktem kontrolnym, aby zatrzymać procesy, których nie da się w nim zapisać (serwer X, dbus) |
| `rediacc.hub.hook.checkpoint.post_restore` | Po przywróceniu, aby uruchomić je ponownie |

## Punkt kontrolny i limit bezczynności

Uruchom Hub z `--checkpoint` i niezerowym `--idle-timeout`. Dla bezczynnych kontenerów tworzony jest wtedy punkt kontrolny, a demon użytkownika się zatrzymuje. Następne logowanie przywraca otwarte pliki, procesy i sesje terminala w kilka sekund. Po trzech kolejnych nieudanych punktach kontrolnych u jednego użytkownika Hub wraca do zatrzymywania i ponownego tworzenia jego kontenera. `--idle-timeout=0` utrzymuje kontenery uruchomione bezterminowo.

## Tryb efemeryczny

`rediacc.hub.mode=ephemeral` daje czyste środowisko przy każdym logowaniu, do demonstracji, szkoleń lub CI. Przestrzeń robocza znajduje się w pamięci RAM, a kontener jest usuwany po zatrzymaniu. Domyślny tryb `persistent` zachowuje przestrzeń roboczą.

## Powiązane

- [Hub](/pl/docs/hub)
- [OAuth w Hub](/pl/docs/hub-oauth)
- [Obsługa Hub](/pl/docs/hub-operations)
