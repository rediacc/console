---
title: "Dokumentacja serwera"
description: "Gdzie leżą pliki repozytoriów, które usługi w tle utrzymują działanie repozytoriów i codzienne zadania na serwerze Rediacc."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3
language: pl
sourceHash: "8a22892414c7dfef"
---

# Dokumentacja serwera

Ta strona opisuje, co oferuje serwer Rediacc, gdy zadanie wymaga więcej niż codziennych poleceń `rdc`: gdzie leżą pliki repozytoriów, co utrzymuje ich działanie i jak wykonać częste zadania. Większość pracy wykonuje się ze stacji roboczej za pomocą `rdc`. Ogólną budowę opisuje strona [Architektura](/pl/docs/architecture), a dwie części Rediacc strona [CLI i agent na serwerze](/pl/docs/cli-and-server-agent).

## Układ katalogów

Magazyn danych zawiera wszystkie repozytoria na maszynie, domyślnie w `/mnt/rediacc`. Pliki repozytorium można odczytać tylko wtedy, gdy jest zamontowane, a powłoka otwarta poleceniem `rdc term connect my-app` zaczyna pracę w jego katalogu. Każda usługa ma własny katalog:

```
{service}/
├── docker-compose.yml
├── Rediaccfile
└── data/
```

Obrazy Dockera, woluminy i dane kontenerów również są przechowywane w repozytorium, więc są szyfrowane razem z nim i przenoszą się z nim w kopiach zapasowych i forkach.

## Usługi systemd

Agent Rediacc działa na maszynie jako usługi w tle i przy normalnej pracy nie wymaga uwagi. Usługi te:

- Uruchamiają po jednym izolowanym demonie Docker dla każdego zamontowanego repozytorium.
- Utrzymują trasy reverse proxy zgodne z działającymi kontenerami.
- Montują przy starcie systemu repozytoria z autostartem i co kilka minut restartują każde z nich, które przestało działać.

`rdc machine status server-1` je pokazuje, a `rdc machine health server-1` zgłasza usługę, która nie działa. Po aktualizacji `rdc machine restart-services server-1` przenosi je na nową wersję. Zobacz [Autostart przy starcie systemu](/pl/docs/services-autostart).

## Częste zadania

### Uruchomienie polecenia w kontenerze

```bash
rdc repo exec my-app -c {container} -i -- bash
```

### Odtworzenie usług po zmianie konfiguracji

Uruchom ponownie `rdc repo up` ze stacji roboczej:

```bash
rdc repo up my-app
```

Zmienione kontenery są tworzone od nowa. W powłoce repozytorium `renet compose -- up -d`, uruchomione w katalogu z plikiem `docker-compose.yml`, robi to samo dla jednej usługi.

### Ustalenie, który demon uruchamia kontener

```bash
rdc machine status server-1
```

Raport wymienia każde repozytorium wraz z jego kontenerami. `rdc repo status my-app` zawęża go do jednego repozytorium.

### Tworzenie i uruchamianie repozytorium

1. Utwórz je. Repozytoria są domyślnie szyfrowane:

   ```bash
   rdc repo create my-app -m server-1 --size 2G
   ```

2. Dodaj do repozytorium `docker-compose.yml` i `Rediaccfile`.
3. Uruchom je:

   ```bash
   rdc repo up my-app
   ```

## Wskazówki

- Uruchamiaj compose w katalogu, w którym jest `docker-compose.yml`.
- Po wdrożeniu nigdy nie zmieniaj slotu adresu usługi w `.rediacc.json`.
- Od czasu do czasu uruchom `rdc machine prune server-1 --dry-run`, aby znaleźć pozostałe zasoby.
- Przed ryzykownymi zmianami zrób migawkę kopii zapasowej (`rdc backup snapshot`).
- Utrata hasła repozytorium oznacza utratę jego danych.

## Powiązane

- [Dokumentacja serwera: polecenia](/pl/docs/server-reference-commands)
- [Dokumentacja serwera: pamięć masowa](/pl/docs/server-reference-storage)
- [Sieć](/pl/docs/networking)
- [Hub](/pl/docs/hub)
