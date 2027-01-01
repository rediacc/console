---
title: Obsługiwane systemy i ograniczenia punktów kontrolnych
description: "Obsługiwane systemy operacyjne i wymagania dotyczące jądra."
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: pl
sourceHash: "a19b6b4d82c5a57e"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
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

Opcja `--checkpoint` nie jest przyjmowana w tej wersji. Aplikacja startuje ze swojego dysku. Co to oznacza dla aplikacji, opisują [Zasady migracji na żywo](/pl/docs/rules-of-rediacc-criu).

## Powiązane

- [Wymagania](/pl/docs/requirements)
- [Limity i przydziały](/pl/docs/limits)
