---
title: Pamięć masowa i szyfrowanie
description: Jak repozytoria są szyfrowane w spoczynku kluczem przechowywanym w konfiguracji klienta, dwa rodzaje magazynu danych i repozytoria Kubernetes
category: Concepts
tags:
  - repositories
  - storage
subcategory: architecture
order: 0.1
language: pl
sourceHash: "f5d9b49f65289ae0"
---

# Pamięć masowa i szyfrowanie

W obu rodzajach pamięci masowej każde repozytorium jest szyfrowane w spoczynku własnym kluczem, a klucz jest przechowywany w konfiguracji klienta. Repozytoria znajdują się w magazynie danych, osobnym na każdej maszynie. Ta strona opisuje, co chroni szyfrowanie, dwa rodzaje magazynu danych i repozytoria Kubernetes. Ogólny projekt opisuje strona [Architektura](/pl/docs/architecture).

Repozytoria są przechowywane w magazynie danych serwera (domyślnie `/mnt/rediacc`). Każde repozytorium:

1. Ma losowo wygenerowane hasło, zwane kluczem dysku.
2. Jest zaszyfrowane w całości: dane aplikacji, obrazy Docker i woluminy.
3. Jest odblokowane tylko wtedy, gdy jest zamontowane, i tylko swoim kluczem dysku.

Klucz dysku jest przechowywany w konfiguracji CLI i **nigdy** na serwerze, więc gdy aplikacja jest zatrzymana i zablokowana, bez niego nikt nie odczyta danych, nawet z uprawnieniami root na serwerze lub z kopią jego dysków. Gdy aplikacja działa, osoba z uprawnieniami root na serwerze może je odczytać. Gdy włączony jest autostart, na serwerze zostaje drugi klucz, aby repozytorium montowało się przy starcie systemu. Zobacz [Autostart przy starcie systemu](/pl/docs/services-autostart).

## Rodzaje pamięci masowej

Rodzaj wybiera się raz, przy tworzeniu magazynu danych.

| Rodzaj | Gdzie są dane | Forki |
|---|---|---|
| **Local** (domyślny) | Magazyn danych na własnym dysku maszyny | Gotowe w kilka sekund niezależnie od rozmiaru, dodatkowe miejsce na dysku tylko w miarę zmian w forku |
| **Ceph RBD** | Obraz w zewnętrznym klastrze Ceph | Tak samo, a poza tym jednym poleceniem `rdc datastore fork` można utworzyć fork całego magazynu danych |

Oba rodzaje udostępniają ten sam model repozytorium, więc polecenia `repo`, kopie zapasowe i forki działają identycznie. Przy Ceph dzierżawcy są od siebie odizolowani wewnątrz klastra. W obu rodzajach każde repozytorium jest szyfrowane własnym kluczem. Wolumin Ceph pod nimi nie jest szyfrowany drugi raz. Jak zainicjować każdy rodzaj, opisuje strona [Konfiguracja maszyny](/pl/docs/setup), a polecenia magazynu danych strona [Opis serwera](/pl/docs/server-reference).

## Repozytoria Kubernetes

Maszyna może też obsługiwać **klastry**. Kontenerem jest klaster, a repozytorium Kubernetes to przestrzeń nazw wewnątrz niego.

- Klaster wraz ze stanem i danymi jest forkowany i migrowany jako jedna całość.
- Repozytorium Kubernetes to przestrzeń nazw `<repo>` i jej woluminy. Trwałe woluminy każdego repozytorium są forkowane niezależnie od pozostałych.
- `KUBECONFIG` jest wstrzykiwany tak samo jak `DOCKER_HOST` w repozytoriach Docker.

`rdc cluster fork` klonuje cały klaster razem z danymi, a `rdc cluster migrate` przenosi go na inną maszynę w tej samej pamięci Ceph z krótkim przełączeniem. Model, polecenia i zmierzone czasy przełączenia opisuje strona [Kubernetes](/pl/docs/kubernetes).

## Powiązane

- [Architektura](/pl/docs/architecture)
- [Konfiguracja maszyny](/pl/docs/setup)
- [Kubernetes](/pl/docs/kubernetes)
