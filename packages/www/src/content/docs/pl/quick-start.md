---
title: Szybki start
description: Zainstaluj rdc, dodaj serwer i uruchom usługę w kontenerze w zaszyfrowanym repozytorium.
category: Guides
tags:
  - getting-started
  - containers
subcategory: setup
order: -1
language: pl
sourceHash: "221846a8e7bff970"
---

# Szybki start

Rediacc uruchamia zaszyfrowane, odizolowane środowiska kontenerowe na serwerach należących do klienta. Repozytorium to jeden zaszyfrowany plik na dysku. Po zamontowaniu staje się folderem z własnym demonem Docker i danymi aplikacji. Z tą stroną przejdziesz od świeżej stacji roboczej do działającej usługi i jej forka.

Potrzebne są dwa narzędzia. `rdc` to CLI na stacji roboczej. Agent Rediacc działa na serwerze i instaluje go `rdc machine setup`, więc na serwerze nic nie trzeba instalować ręcznie.

## Instalacja CLI

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
rdc doctor
```

`rdc doctor` sprawdza zestaw narzędzi i klucz SSH. Windows, menedżery pakietów i Docker opisuje strona [Instalacja](/pl/docs/installation); wymagania serwera są na stronie [Wymagania](/pl/docs/requirements).

## Przekazanie rdc klucza SSH

Serwer musi ufać kluczowi publicznemu stacji roboczej.

```bash
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519
ssh-copy-id -i ~/.ssh/id_ed25519 user@your-server-ip
rdc config ssh set --key ~/.ssh/id_ed25519
```

## Dodanie i przygotowanie serwera

Jeśli masz konto, przed dodaniem serwera uruchom `rdc auth login`, a potem [`rdc vault enable`](/pl/docs/config-storage-sync). Portal konta pokaże wtedy serwery i aplikacje z tego komputera.

```bash
rdc machine add my-server --ip 192.168.1.100 --user admin
rdc machine setup my-server
```

Drugie polecenie skanuje klucze hosta, instaluje agenta Rediacc i tworzy zaszyfrowany magazyn danych. Opcje opisuje strona [Konfiguracja maszyny](/pl/docs/setup).

## Tworzenie i uruchamianie repozytorium

1. Utwórz repozytorium o rozmiarze 2 GB. Zostanie zamontowane, a jego demon Docker się uruchomi:

   ```bash
   rdc repo create my-app -m my-server --size 2G
   ```

2. Wypisz szablony i zastosuj jeden. Repozytorium potrzebuje `docker-compose.yml` i `Rediaccfile`, zanim cokolwiek się uruchomi:

   ```bash
   rdc repo admin template list
   rdc repo admin template apply my-app --template app-postgres
   ```

3. Uruchom usługi, a potem sprawdź stan:

   ```bash
   rdc repo up my-app
   rdc repo status my-app
   ```

`repo up` w razie potrzeby montuje repozytorium.

## Praca wewnątrz repozytorium

```bash
rdc vscode connect my-app
rdc term connect my-app
rdc repo tunnel my-app -c app
```

VS Code i terminal otwierają się w piaskownicy repozytorium, gdzie `docker ps` pokazuje tylko kontenery tego repozytorium. Tunel przekierowuje port kontenera na `localhost`. Przesyłanie plików i inne opcje opisuje strona [Narzędzia](/pl/docs/tools).

## Fork repozytorium

```bash
rdc repo fork my-app --tag experiment --up
rdc repo list -m my-server
rdc repo delete my-app:experiment
```

Fork to odizolowana kopia, która współdzieli niezmienione dane z oryginałem. Dlatego jest gotowa w kilka sekund, niezależnie od rozmiaru repozytorium. To bezpieczne miejsce na test migracji lub aktualizacji. Usunięcie forka nie narusza oryginału.

## Kopia zapasowa i przenoszenie

```bash
rdc backup snapshot my-app
rdc repo push my-app --to backup-server
```

Migawki trafiają do magazynu fragmentów i wymagają serwera kont oraz repozytorium z licencją. `repo push` kopiuje repozytorium na inną maszynę. Harmonogramy, retencję i przywracanie opisuje strona [Kopie zapasowe i przywracanie](/pl/docs/backup-restore).

## Powiązane

- [Repozytoria](/pl/docs/repositories): zmiana rozmiaru, fork i promote
- [Usługi](/pl/docs/services): Rediaccfile
- [Sieć](/pl/docs/networking): domeny i TLS
- [Architektura](/pl/docs/architecture): model izolacji
- [Przewodnik po migracji](/pl/docs/migration): przeniesienie istniejącego projektu
- [Zasady Rediacc](/pl/docs/rules-of-rediacc): przed pierwszym wdrożeniem produkcyjnym
- [Rozwiązywanie problemów](/pl/docs/troubleshooting)
