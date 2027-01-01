---
title: "Rozwiązywanie problemów: Docker"
description: "Napraw kontenery na niewłaściwym demonie Docker, kontenery bez sieci i demona repozytorium, który nie działa po aktualizacji agenta Rediacc."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.2
language: pl
sourceHash: "baaa161ad9ff5978"
---

# Rozwiązywanie problemów: Docker

Każde repozytorium ma własnego demona Docker, odizolowanego od hosta i od innych repozytoriów. Większość problemów z Dockerem wynika z wysyłania poleceń do niewłaściwego demona albo z tej izolacji.

## Polecenia Docker trafiają do niewłaściwego demona

Każde repozytorium ma własnego demona Docker. Polecenia Docker uruchamiaj przez powłokę repozytorium, która wybiera właściwego demona:

```bash
rdc term connect my-app@server-1 -c "docker ps"
```

Kontenery widoczne w demonie Docker samego hosta pochodzą zwykle z `sudo docker` w Rediaccfile. `sudo` usuwa zmienne środowiskowe, które wybierają demona repozytorium, a Rediacc blokuje takie wywołanie. Usuń `sudo`: funkcje w Rediaccfile i tak działają z uprawnieniami, których potrzebują.

## Brak sieci w `docker run`

Kontener uruchomiony zwykłym `docker run` w powłoce repozytorium nie ma routowalnej sieci, więc `apt update`, `pip install` i `curl` kończą się błędem DNS. To celowe: repozytoria są od siebie odizolowane, a usługi uruchomione przez `renet compose` dostają własne adresy. Dla jednorazowego kontenera dodaj `--network host`:

```bash
docker run --rm --network host -it ubuntu bash
```

Dla usług produkcyjnych użyj Rediaccfile ([Usługi](/pl/docs/services)).

## Demon nie działa po aktualizacji agenta Rediacc

Konfiguracja Dockera w repozytorium jest budowana od nowa przy każdym starcie, więc migracja nie jest potrzebna. Uruchom demony repozytoriów ponownie na zainstalowanej wersji, po jednym repozytorium naraz. To restartuje kontenery każdego repozytorium:

```bash
rdc machine restart-services server-1 --include-docker
```

Jeśli jedno repozytorium nadal nie działa, zatrzymaj je i uruchom, a potem odczytaj problemy wykryte na maszynie:

```bash
rdc repo down my-app -m server-1
rdc repo up my-app -m server-1
rdc machine health server-1
```

## Powiązane

- [Rozwiązywanie problemów](/pl/docs/troubleshooting)
- [Usługi](/pl/docs/services)
