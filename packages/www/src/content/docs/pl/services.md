---
title: Usługi
description: >-
  Wdrażaj usługi w kontenerach i zarządzaj nimi za pomocą Rediaccfile:
  uruchamianie, zatrzymywanie, operacje zbiorcze i zasady compose obowiązujące
  każdą usługę.
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5
language: pl
sourceHash: "01421373905c026d"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Usługi

Usługi to kontenery, które uruchamia repozytorium. **Rediaccfile**, skrypt Bash w repozytorium, określa, jak je uruchamiać i zatrzymywać, a `renet compose`, polecenie agenta Rediacc na maszynie, uruchamia je na własnym demonie Docker repozytorium.

## Rediaccfile

Rediaccfile nazywa się `Rediaccfile` lub `rediaccfile` i leży w katalogu głównym repozytorium albo w podkatalogu pierwszego poziomu. Ukryte katalogi są pomijane. Plik jest wczytywany poleceniem source, więc jego funkcje działają w jednej powłoce i widzą wyeksportowane zmienne środowiskowe.

| Funkcja | Kiedy działa | Przy błędzie |
|---|---|---|
| `up()` | Przy uruchamianiu repozytorium | Błąd w katalogu głównym zatrzymuje wszystko. Błąd w podkatalogu jest zapisywany, a pozostałe działają dalej |
| `down()` | Przy zatrzymywaniu repozytorium | W miarę możliwości: próbowany jest każdy Rediaccfile |
| `health()` | Przy kontroli stanu | Kod `0` ok, `1` ostrzeżenie, `2` błąd, `75` nadal się rozgrzewa |
| `repair()` | `rdc repo repair` | Naprawia to, co zgłosiła własna funkcja `health()` |

Każda funkcja jest opcjonalna. Minimalny plik:

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

Używaj `renet compose --` zamiast `docker compose`: ustawia sieć hosta, przydziela adresy IP i dodaje etykiety potrzebne proxy, a zwykłe `docker compose` jest odrzucane. Nie używaj `sudo docker`: `sudo` usuwa `DOCKER_HOST`, a Rediacc to blokuje.

### Kolejność i układ

`up` uruchamia najpierw katalog główny, potem podkatalogi od A do Z. `down` działa na podkatalogach od Z do A, a potem na katalogu głównym. Niezależne grupy usług mają osobne podkatalogi z własnymi plikami Rediaccfile i compose.

### Środowisko

| Zmienna | Opis |
|---|---|
| `REDIACC_WORKING_DIR` | Ścieżka montowania repozytorium |
| `REDIACC_REPOSITORY` | GUID repozytorium |
| `REDIACC_NETWORK_ID` | Identyfikator izolowanego środowiska repozytorium |
| `DOCKER_HOST` | Własny demon Docker repozytorium |
| `{SERVICE}_IP` | Adres każdej usługi, na przykład `POSTGRES_IP` |

Kontrole stanu, naprawę, limity czasu i zachowanie przy zamykaniu opisuje [Cykl życia Rediaccfile](/pl/docs/services-lifecycle).

## Uruchamianie i zatrzymywanie

```bash
rdc repo up my-app
rdc repo down my-app
```

`repo up` w razie potrzeby montuje repozytorium, uruchamia jego demona Docker, generuje mapę usług z plików compose i wywołuje `up()` w każdym Rediaccfile. Potem polecenie wypisuje trasy proxy dla każdej usługi, a domeny niestandardowe pojawiają się jako główny URL. 

| Opcja | Dotyczy | Opis |
|---|---|---|
| `--no-start` | `up` | Montuje i przygotowuje bez wywoływania `up()` |
| `--no-wait` | `up` | Kończy się po starcie kontenerów. Kontrole stanu dokańczają się w tle |
| `--unmount` | `down` | Dodatkowo zatrzymuje demona Docker i odmontowuje repozytorium |
| `--skip-router-restart` | obu | Nie odświeża tras proxy |

Po `up()` każda usługa HTTP jest sprawdzana, aż zacznie przyjmować połączenia, więc pierwsze żądanie nie dostaje błędu 502 z proxy. Sprawdzanie kończy się po 15 sekundach, a `--no-wait` je pomija.

## Operacje zbiorcze

```bash
rdc repo up --all -m server-1
rdc repo down --all -m server-1
```

`down --all` zatrzymuje także forki. `up --all` uruchamia forki tylko z `--include-forks`, a każdy pominięty wymienia wraz z poleceniem, które go uruchamia.

| Opcja | Opis |
|---|---|
| `--include-forks` | Tylko `up`: uruchamia także forki |
| `--dry-run` | Pokazuje, co by się stało |
| `--parallel` | Tylko `up`: wykonuje operacje równolegle |
| `--concurrency <n>` | Tylko `up`: maksymalna liczba równoczesnych operacji (domyślnie 3) |

## Sekrety w compose

Nie trzymaj prawdziwych danych uwierzytelniających w plikach compose ani w plikach `.env` w repozytorium, bo forki je dziedziczą. [Sekrety repozytorium](/pl/docs/repositories-secrets) są wstrzykiwane podczas wdrożenia i nie są kopiowane do forków.

## Powiązane

- [Cykl życia Rediaccfile](/pl/docs/services-lifecycle): kontrole stanu, naprawa, limity czasu
- [Uprawnienia i capabilities](/pl/docs/services-privileges)
- [Sieć usług](/pl/docs/services-networking)
- [Autostart przy starcie systemu](/pl/docs/services-autostart)
- [Sieć](/pl/docs/networking) oraz [CLI i agent na serwerze](/pl/docs/cli-and-server-agent)
