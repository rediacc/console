---
title: "Narzędzia"
description: "Synchronizuj pliki, otwieraj terminale, tuneluj porty i łącz VS Code z maszynami i repozytoriami przez SSH."
category: "Guides"
tags:
  - cli
  - operations
subcategory: cli-tools
order: 9
language: pl
sourceHash: "968cd9b127ce6f47"
---

# Narzędzia

Te polecenia obejmują codzienną pracę na maszynach i repozytoriach: `repo sync` przenosi pliki, `term` otwiera powłoki, `repo logs` i `repo exec` dają dostęp do kontenerów, a `vscode` otwiera edytor. Wszystkie działają przez SSH. Aktualizację CLI opisuje strona [Instalacja](/pl/docs/installation).

## Synchronizacja plików

`repo sync` używa rsync przez SSH. Ścieżki zdalne są względne wobec punktu montowania repozytorium.

```bash
# Directory contents merge into the remote directory
rdc repo sync upload my-app --local ./src --remote /app/src

# Single file with an explicit destination
rdc repo sync upload my-app --local ./config.yml --remote-file /app/conf/config.yml

# Download a directory, or one file into an existing local directory
rdc repo sync download my-app --remote /app/data --local ./data
rdc repo sync download my-app --remote-file /app/conf/config.yml --local ./conf

```

`--local` przy przesyłaniu przyjmuje kilka ścieżek. `--remote` i `--remote-file` wzajemnie się wykluczają, a `--remote-file` wymaga dokładnie jednego pliku lokalnego.

| Opcja | Opis |
|--------|-------------|
| `--dry-run` | Podgląd zmian bez przesyłania |
| `--mirror` | Usuwa nadmiarowe pliki w miejscu docelowym; tylko gdy źródłem jest katalog |
| `--verify` | Weryfikuje sumy kontrolne po przesłaniu |
| `--exclude <patterns...>` | Pomija pasujące ścieżki |

## Otwieranie terminala

```bash
rdc term connect server-1
rdc term connect my-app
rdc term connect my-app -c "docker ps"
```

Nazwa maszyny otwiera powłokę na serwerze. Nazwa repozytorium otwiera powłokę w piaskownicy repozytorium, z `DOCKER_HOST` ustawionym na własnego demona repozytorium, więc `docker ps` pokazuje tylko jego kontenery. `-c` wykonuje jedno polecenie i kończy działanie.

## Dostęp do kontenerów

```bash
rdc repo logs my-app -c <container> --follow
rdc repo exec my-app -c <container> -- ls -la
rdc repo exec my-app -c <container> -i -- bash
```

Oba polecenia wskazują kontener przez `-c`. `repo logs` przyjmuje też `--lines <n>` i `--timestamps`. `repo exec` przyjmuje `-i`, aby utrzymać otwarte stdin, czego wymaga powłoka, oraz `-u <user>`.

Stan kontenerów na całej maszynie pokazuje `rdc machine status server-1 --containers`.

## Przekierowanie portu

```bash
rdc repo tunnel my-app -c db --port 5432 --local 15432
```

Tunel otwiera lokalny port, który prowadzi do kontenera. Bez `--port` polecenie wykrywa port pojedynczego działającego kontenera.

## Korzystanie z VS Code

Zainstaluj rozszerzenie [Remote - SSH](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-ssh), a potem:

```bash
rdc vscode connect my-app
```

Polecenie znajduje VS Code, zapisuje konfigurację SSH i otwiera okno Remote SSH w ścieżce repozytorium. Powiązane polecenia:

`rdc vscode list` pokazuje połączenia utworzone tym poleceniem, `rdc vscode cleanup --all` usuwa je wszystkie, `-c <name>` usuwa jedno, a `rdc vscode check` sprawdza VS Code i rozszerzenie.

### VS Code w przeglądarce

Bez lokalnego VS Code uruchom edytor z wnętrza piaskownicy repozytorium i otwórz go w dowolnej przeglądarce:

```bash
rdc vscode connect my-app --browser
```

Serwer edytora jest instalowany na maszynie raz i działa w piaskownicy, więc drzewo plików i terminal widzą dokładnie to, co widzi repozytorium. Tunel SSH i adres URL ważny dla jednej sesji otwierają przeglądarkę. Serwer działa dalej po zamknięciu tunelu, więc ponowne połączenie z niego korzysta. Zarządzasz nim poleceniami `rdc vscode serve status my-app` i `rdc vscode serve stop my-app`.

| Opcja | Opis |
|--------|-------------|
| `--no-open` | Wypisuje URL zamiast otwierać przeglądarkę |
| `--url-only` | Wypisuje jeden wiersz z URL dla skryptów i utrzymuje tunel |
| `--server-provider <id>` | `openvscode` (domyślnie) lub `code-server` |
| `--server-archive <file>` | Instaluje z archiwum tar, które już jest na maszynie, bez internetu |

## Powiązane

- [Repozytoria](/pl/docs/repositories)
- [CLI i agent na serwerze](/pl/docs/cli-and-server-agent)
- [Ściągawka](/pl/docs/rdc-cheat-sheet)
- [Rozwiązywanie problemów](/pl/docs/troubleshooting)
