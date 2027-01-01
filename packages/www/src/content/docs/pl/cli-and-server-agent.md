---
title: "CLI i agent na serwerze"
description: "Co działa na stacji roboczej, co działa na serwerze i dlaczego do codziennej pracy wystarcza rdc."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: architecture
order: 1
language: pl
sourceHash: "fc35718b4066450d"
---

# CLI i agent na serwerze

Rediacc składa się z dwóch części. CLI `rdc` działa na stacji roboczej, a agent Rediacc na każdym serwerze. Ręcznie instaluje się tylko `rdc`. Każde zadanie uruchamia się z `rdc`.

| | rdc | Agent Rediacc |
|---|-----|-------|
| **Działa na** | Stacji roboczej | Każdym serwerze |
| **Łączy się przez** | SSH | Otrzymuje zadania od `rdc` |
| **Używany przez** | Wszystkich | Sterowany przez `rdc`, niczego nie obsługuje się ręcznie |
| **Instalacja** | Instalowany ręcznie | Instalowany i aktualizowany przez `rdc` |

> Codzienna praca odbywa się w całości w `rdc`.

## Jak ze sobą współpracują

Każde polecenie `rdc` wykonuje całe zadanie ze stacji roboczej:

1. Odczytuje lokalną konfigurację (`~/.config/rediacc/rediacc.json`)
2. Łączy się z serwerem przez SSH
3. Aktualizuje agenta Rediacc na serwerze, jeśli potrzebna jest nowsza wersja
4. Wykonuje operację na serwerze
5. Zwraca wynik do terminala

W tym przebiegu nie ma ręcznej sesji SSH ani instalowania czegokolwiek po stronie serwera.

## Do zwykłej pracy używaj `rdc`

Wszystkie typowe zadania wykonuje się przez `rdc` na stacji roboczej:

```bash
# Set up a new server
rdc machine setup server-1

# Create and start a repository
rdc repo create my-app -m server-1 --size 10G
rdc repo up my-app

# Stop a repository
rdc repo down my-app

# Check machine health
rdc machine health server-1
```

Pełny przykład krok po kroku znajdziesz w [Szybkim starcie](/pl/docs/quick-start).

Interaktywną powłokę na serwerze otwiera `rdc term connect server-1`. Niewielki zestaw poleceń do pracy bezpośrednio na serwerze, na przykład do awaryjnego odtwarzania, gdy stacja robocza nie może się połączyć, opisuje [Dokumentacja serwera](/pl/docs/server-reference). Wymagają one uprawnień root (`sudo`).

## Eksperymentalne: `rdc ops` (lokalne maszyny wirtualne)

`rdc ops` zarządza lokalnym klastrem maszyn wirtualnych na stacji roboczej:

```bash
rdc ops setup              # Install prerequisites (KVM or QEMU)
rdc ops up --basic         # Start a minimal cluster
rdc ops status             # Check VM status
rdc ops ssh --vm-id 1  # SSH into bridge VM
rdc ops ssh --vm-id 1 -c hostname  # Run a command on bridge VM
rdc ops down               # Destroy cluster
```

> Działa przez lokalny adapter.

Te polecenia działają lokalnie, nie przez SSH. Pełny opis znajdziesz na stronie [Eksperymentalne maszyny wirtualne](/pl/docs/experimental-vms).

## Uwaga o Rediaccfile

`Rediaccfile` uruchamia i zatrzymuje swoje usługi przez `renet compose -- ...`, polecenie agenta Rediacc. Funkcje Rediaccfile działają na serwerze, gdzie agent jest już zainstalowany, więc ten sam plik działa na każdej maszynie.

Ze stacji roboczej uruchamiaj i zatrzymuj obciążenia poleceniami `rdc repo up` i `rdc repo down`.
