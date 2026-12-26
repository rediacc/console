---
title: "Dokumentacja serwera: polecenia"
description: "Polecenia rdc dla repozytoriów, compose, demonów, proxy, statusu, punktów kontrolnych i konserwacji serwera oraz kilka poleceń uruchamianych na samym serwerze."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3.1
language: pl
sourceHash: "7cddf6671a5237c9"
---

# Dokumentacja serwera: polecenia

Każde zadanie na serwerze ma polecenie `rdc`, które uruchamia się ze stacji roboczej, obsługuje dane logowania i sam ustala maszynę. Kilka poleceń działa na samym serwerze: w pliku Rediaccfile lub w powłoce roota otwartej przez `rdc term connect`. Uruchom dowolne polecenie z `--help`, aby zobaczyć wszystkie opcje. Przebiegi pracy opisuje [Dokumentacja serwera](/pl/docs/server-reference).

## Repozytoria

| Zadanie | Polecenie |
|---|---|
| Lista | `rdc repo list -m server-1` |
| Szczegóły | `rdc repo status my-app` |
| Utworzenie | `rdc repo create my-app -m server-1 --size 2G` |
| Uruchomienie (montowanie, potem `up()`) | `rdc repo up my-app` |
| Zatrzymanie (`down()`) | `rdc repo down my-app` |
| Fork (gotowy w kilka sekund przy każdym rozmiarze) | `rdc repo fork my-app --tag {tag}` |
| Powiększenie w trakcie działania | `rdc repo expand my-app --size 4G` |
| Usunięcie ze wszystkimi danymi | `rdc repo delete my-app` |

## Compose i Docker

W pliku Rediaccfile funkcje `up()` i `down()` uruchamiają i zatrzymują usługi przez `renet compose`, polecenie agenta Rediacc na serwerze:

```bash
renet compose -- up -d
renet compose -- down
```

Ze stacji roboczej czytaj dzienniki i uruchamiaj polecenia w kontenerze przez `rdc`:

```bash
rdc repo logs my-app -c {container}
rdc repo exec my-app -c {container} -- ps aux
```

Uruchamiaj compose z katalogu, który zawiera `docker-compose.yml`.

## Status

```bash
rdc machine status server-1        # system, repositories, containers and services
rdc repo list -m server-1          # repositories with status and disk usage
rdc repo status my-app             # one repository: mount, daemon, containers, disk
```

## Demony

Każde repozytorium ma własnego demona Docker, który uruchamia się i zatrzymuje razem z nim:

```bash
rdc repo status my-app             # is the daemon running
rdc repo health my-app             # run the repository's health checks
rdc repo repair my-app             # run its repair steps, then check again
```

## Proxy

```bash
rdc machine infra show server-1    # proxy, DNS and certificate configuration
rdc machine infra push server-1    # apply it to the machine
```

Na serwerze `sudo renet proxy status`, `sudo renet proxy routes` i `sudo renet proxy health` pokazują proxy, jego trasy i ich stan. Trasy pochodzą z etykiet kontenerów. Zobacz [Sieć](/pl/docs/networking).

## Punkty kontrolne

Punkt kontrolny zapisuje stan działających kontenerów, aby fork lub przywrócenie mogły wznowić je w tym samym miejscu. Zapisz go podczas tworzenia forka:

```bash
rdc repo fork my-app --tag {tag} --checkpoint
```

Fork wznawia zapisane procesy przy pierwszym `rdc repo up`. Obraz pamięci jest przywracany tylko wtedy, gdy od chwili jego utworzenia nic nie działało na dysku. W przeciwnym razie aplikacja startuje ze swojego dysku, a rdc o tym informuje. Zobacz [Zasady migracji na żywo](/pl/docs/rules-of-rediacc-criu).

## Kopie zapasowe

Używaj `rdc backup snapshot` oraz `rdc repo push` lub `rdc repo pull`. Same obsługują dane logowania i ustalają maszynę. Zobacz [Kopie zapasowe i przywracanie](/pl/docs/backup-restore).

## Konserwacja

```bash
rdc machine prune server-1 --dry-run   # preview leftover resources
rdc machine prune server-1             # remove them
rdc datastore list server-1            # datastores on the machine
rdc datastore status <datastore>       # one datastore: usage, repositories, snapshots
rdc repo trim -m server-1              # return freed space to the datastore
rdc machine repair server-1            # run the safe fixes for health findings
```

## Piaskownica systemu plików

Sesje powłoki otwarte w repozytorium, przez `rdc term connect my-app` lub `rdc vscode connect my-app`, są ograniczone do plików tego repozytorium. Ograniczenie nakłada serwer i nie trzeba nic konfigurować.

## Hub

`renet hub` instaluje na serwerze środowiska dla poszczególnych użytkowników i nimi zarządza. Zobacz [Hub](/pl/docs/hub).

## Powiązane

- [Dokumentacja serwera](/pl/docs/server-reference)
- [Dokumentacja serwera: pamięć masowa](/pl/docs/server-reference-storage)
- [CLI i agent na serwerze](/pl/docs/cli-and-server-agent)
