---
title: "Obsługa Hub"
description: "Monitoruj środowiska Hub za pomocą pulpitu i dziennika audytu oraz usuwaj porzucone dane użytkowników."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.3
language: pl
sourceHash: "8207245f4d8e46db"
sourceCommit: "9cebff837d5360aba50bc00c0bc44c2db97a84df"
---

# Obsługa Hub

Ta strona opisuje codzienne zadania przy działającym Hub: pulpit, dziennik audytu i usuwanie porzuconych danych użytkowników. Instalację opisuje strona [Hub](/pl/docs/hub).

## Pulpit

Każdy użytkownik ma pulpit pod adresem `/_hub/dashboard` w domenie Hub. Pokazuje on działające środowiska wraz ze stanem i szablonem, linki otwierające każdą trasę jednym kliknięciem, liczniki bezczynności oraz zajętość dysku, liczbę kontenerów i obrazów każdego użytkownika. Statystyki odświeżają się mniej więcej co 30 sekund.

## Dziennik audytu

Każde zdarzenie dotyczące kontenera lub obrazu wywołane przez użytkownika na demonie tego użytkownika (create, start, stop, destroy, kill, pull, push) jest dopisywane jako jeden wiersz JSON do `/var/log/rediacc/hub/<user>.log`:

```json
{"ts":"2026-04-16T05:53:12Z","user":"alice","type":"container","action":"start","resource":"abc123...","attrs":{"image":"hello-world:latest"}}
```

Dziennik jest ciągły, gdy kontener zostaje usunięty i powstaje nowy. Jego rozmiar ogranicz za pomocą `logrotate`:

```
/var/log/rediacc/hub/*.log {
  daily
  rotate 30
  compress
  missingok
  notifempty
  copytruncate
}
```

## Usuwanie porzuconych danych

Na długo działających hostach gromadzą się katalogi danych (data-root) poszczególnych użytkowników. Najpierw wyświetl podgląd, a potem usuń te katalogi, których demon już nie istnieje i które są starsze niż próg (domyślnie 30 dni). Obrazy w nich też zostaną usunięte:

```bash
sudo renet hub gc <workspace-dir> --dry-run
sudo renet hub gc <workspace-dir> --max-age=30d
```

Aby robić to codziennie, zaplanuj drugie polecenie w harmonogramie hosta, na przykład w cron. `--max-age` przyjmuje godziny, dni lub tygodnie, na przykład `12h`, `30d` lub `2w`, ale nie `0`.

## Zatrzymywanie środowiska użytkownika

[Pulpit](#dashboard) ma przy każdym środowisku przycisk **Stop**. Użytkownicy zatrzymują własne środowiska. Administrator widzi wszystkie środowiska i może zatrzymać każde z nich. Zatrzymanie kończy działające procesy. Przestrzeń robocza i katalog domowy zostają, z wyjątkiem [trybu efemerycznego](/pl/docs/hub-configuration#ephemeral-mode).

Aby wskazać administratorów, ustaw w `hub/.env` zmienną `HUB_ADMIN_USERS` na ich nazwy użytkowników, rozdzielone przecinkami, i uruchom ponownie Hub na maszynie:

```bash
sudo systemctl restart rediacc-hub
```

Ponowne uruchomienie nie zatrzymuje środowisk, a użytkownicy pozostają zalogowani.

Root może też pracować na maszynie z Hub, bez logowania. Gdy Hub nasłuchuje na innym porcie niż 7112, dodaj `--port <port>`:

```bash
sudo renet hub status           # all containers, as JSON
sudo renet hub stop alice       # stop one user's container
sudo renet hub signout alice    # end one user's sign-in, --all for everyone
```

Usunięcie użytkownika u dostawcy działa od następnego logowania. `signout` odbiera dostęp od razu i zamyka otwarte terminale, ale środowisko działa dalej do `stop` lub do upływu limitu bezczynności. Wyloguj użytkownika przed zatrzymaniem, ponieważ następne żądanie zalogowanego użytkownika uruchamia środowisko od nowa.

`HUB_ADMIN_USERS`, te trzy polecenia i `--max-age` w dniach lub tygodniach wymagają agenta Rediacc nowszego niż 4.0.1. `rdc machine setup <machine>` go aktualizuje.

## Powiązane

- [Hub](/pl/docs/hub)
- [Konfiguracja Hub](/pl/docs/hub-configuration)
- [OAuth w Hub](/pl/docs/hub-oauth)
- [Kopie zapasowe i przywracanie](/pl/docs/backup-restore)
