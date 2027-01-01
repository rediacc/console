---
title: "Konfiguracja maszyny"
description: "Utwórz konfigurację, zarejestruj serwer i przygotuj go na zaszyfrowane repozytoria."
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3
language: pl
sourceHash: "af09c2e52c2868a8"
---

# Konfiguracja maszyny

Maszyna to serwer, na którym działają repozytoria. Wystarczą trzy polecenia: pierwsze tworzy konfigurację, drugie rejestruje serwer, a trzecie go przygotowuje. Ruch publiczny, backendy pamięci masowej i tworzenie serwerów w chmurze są opcjonalne i opisane na osobnych stronach.

## Tworzenie konfiguracji

Konfiguracja to nazwany plik z ustawieniami SSH, maszynami i przypisaniami repozytoriów. Jest przechowywana w `~/.config/rediacc/<name>.json`; domyślna konfiguracja to `rediacc.json` i powstaje automatycznie przy pierwszym użyciu.

```bash
rdc config init my-infra --ssh-key ~/.ssh/id_ed25519
```

Aby później zmienić klucz, uruchom `rdc config ssh set --key <path>`.

## Dodawanie maszyny

```bash
rdc machine add server-1 --ip 203.0.113.50 --user deploy
```

| Opcja | Opis |
|--------|-------------|
| `--ip <address>` | Adres IP lub nazwa hosta serwera |
| `--user <username>` | Użytkownik SSH, który musi mieć uprawnienia `sudo` |
| `--port <port>` | Port SSH, domyślnie `22` |

Polecenie pobiera klucze hosta SSH serwera. Po ponownej instalacji serwera odśwież je poleceniem `rdc machine scan-keys server-1`. Zarejestrowane maszyny wyświetla `rdc machine list`.

## Przygotowanie maszyny

```bash
rdc machine setup server-1
```

Polecenie instaluje pasującego agenta Rediacc, Dockera, containerd i narzędzia szyfrowania dysków, tworzy użytkownika systemowego `rediacc` i przygotowuje magazyn danych, w którym leżą zaszyfrowane repozytoria. Można je bezpiecznie uruchomić ponownie.

| Opcja | Opis |
|--------|-------------|
| `--datastore-path <path>` | Katalog magazynu danych na serwerze, domyślnie `/mnt/rediacc` |
| `--datastore-size <size>` | Część dysku do przydzielenia, domyślnie `95%`; przyjmuje `50G` lub `1T` |
| `--offline` | Instalacja bez dostępu do sieci: bez wywołań menedżera pakietów, więc Docker i jego narzędzia muszą być już zainstalowane |
| `--no-converge` | Nie restartuje demonów repozytoriów, które działają w starszym układzie środowiska uruchomieniowego |
| `--debug` | Szczegółowe komunikaty |

Backendy magazynu danych i zmianę rozmiaru opisuje strona [Magazyny danych](/pl/docs/setup-datastore).

## Sprawdzenie połączenia

```bash
rdc term connect server-1 -c "hostname"
rdc doctor
```

Pierwsze polecenie wykonuje jedno polecenie przez SSH. `rdc doctor` sprawdza lokalne narzędzia, klucz SSH i konfigurację. Błędy wyjaśnia strona [Rozwiązywanie problemów](/pl/docs/troubleshooting).

## Konfiguracja infrastruktury

Maszyna obsługująca ruch publiczny potrzebuje domeny bazowej, adresów publicznych i kontaktu TLS. Ustawisz je poleceniem `rdc machine infra set`, a wyślesz poleceniem `rdc machine infra push`. Opcje i działanie DNS opisuje strona [Konfiguracja ruchu publicznego](/pl/docs/setup-infrastructure).

## Wiele konfiguracji

Trzymaj osobną konfigurację dla każdego środowiska i wybieraj ją w dowolnym poleceniu przez `--config`:

```bash
rdc config init production --ssh-key ~/.ssh/id_prod
rdc config init staging --ssh-key ~/.ssh/id_staging
rdc repo list -m server-1 --config production
rdc config list
rdc config show
```

`rdc config current` wypisuje aktywną konfigurację. Zmienna środowiskowa `REDIACC_CONFIG` wybiera konfigurację dla całej powłoki.

## Powiązane

- [Magazyny danych](/pl/docs/setup-datastore): lokalna pamięć masowa i Ceph
- [Konfiguracja ruchu publicznego](/pl/docs/setup-infrastructure): domeny, TLS i DNS
- [Provisioning w chmurze](/pl/docs/setup-cloud-provisioning): tworzenie serwerów u dostawcy
- [Wymagania](/pl/docs/requirements): obsługiwane systemy operacyjne serwerów
- [Repozytoria](/pl/docs/repositories): następny krok
