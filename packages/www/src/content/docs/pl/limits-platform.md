---
title: Obsługiwane systemy i ograniczenia punktów kontrolnych
description: Obsługiwane systemy operacyjne, wymagania dotyczące jądra oraz ograniczenia punktów kontrolnych i przywracania.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: pl
sourceHash: "1915c8ae616f4a08"
---

# Obsługiwane systemy i ograniczenia punktów kontrolnych

Maszyny zdalne muszą działać na jednym z poniższych systemów testowanych w CI i z jądrem **6.1 lub nowszym**. Konfiguracja odrzuca starsze jądra z czytelnym błędem. Lista odpowiada [Wymaganiom](/pl/docs/requirements).

## Obsługiwane systemy operacyjne

| System | Minimalna wersja | Domyślne jądro |
|---|---|---|
| Ubuntu | 24.04 LTS (zalecana) | 6.8 |
| Debian | 13 (Trixie) | 6.12 |
| Fedora | 43 | 6.12 |
| openSUSE Leap | 16.0 | 6.4+ |
| Oracle Linux | 10 (UEK) | UEK 7+ |

Jądro 6.1 wprowadza ulepszenia pamięci masowej ważne przy dużych magazynach danych i jest wymagane do izolacji sieciowej, która oddziela repozytoria. Rocky Linux 10 i RHEL 10 nie są obsługiwane, bo ich standardowe jądro nie zawiera modułu pamięci masowej, którego potrzebuje Rediacc. Oracle Linux 10 działa, ponieważ jego Unbreakable Enterprise Kernel zawiera ten moduł.

Wszystkie pięć systemów zapewnia funkcje jądra potrzebne Rediacc, w tym cgroups v2. Landlock jest wymagany: Rediacc nie dopuszcza powłok z kluczem repozytorium ani transferów, gdy kontrola piaskownicy nie zgłasza go jako dostępnego. Cztery systemy włączają Landlock domyślnie. W Oracle Linux 10 trzeba go dodać do listy rozruchowej `lsm=`. Zobacz [Wymagania](/pl/docs/requirements).

## Ograniczenia punktów kontrolnych i przywracania

Migracja na żywo z CRIU ma następujące ograniczenia:

- **Tylko za zgodą (opt-in).** Punkty kontrolne obejmują tylko kontenery z etykietą `rediacc.checkpoint=true`. Bazy danych i usługi bezstanowe po przywróceniu startują od nowa.
- **Jądro.** Linux 6.1 lub nowszy na obu maszynach.
- **Sieć hosta.** Kontenerów z niestandardową konfiguracją sieci nie można objąć punktem kontrolnym.
- **Pamięć.** Punkt kontrolny jest tak duży jak pamięć rezydentna procesu. Proces buforujący 4 GB daje punkt kontrolny o rozmiarze 4 GB.
- **Połączenia TCP.** Aktywne połączenia nie są zachowywane. Przywrócony proces widzi zamknięte gniazda i musi połączyć się ponownie.
- **Fork na żywo na tej samej maszynie.** `rdc repo fork <name> --tag <tag> --checkpoint`, a potem `rdc repo up`, działa, gdy oryginał jest uruchomiony. Przywrócone procesy są przekierowywane z adresów oryginału na adresy forka, a pierwsze ponowne użycie przywróconego połączenia TCP nadal się nie udaje.

## Powiązane

- [Wymagania](/pl/docs/requirements)
- [Limity i przydziały](/pl/docs/limits)
