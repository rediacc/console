---
title: "Limity zasobów repozytorium"
description: "Ogranicz pamięć, CPU, operacje dyskowe i liczbę procesów repozytorium oraz daj mu wolumin w pamięci RAM."
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: pl
sourceHash: "80b5e823cf4a4121"
---

# Limity zasobów repozytorium

Repozytorium domyślnie nie ma limitu pamięci, CPU ani I/O, więc jedno mocno obciążone repozytorium może zabrać zasoby hostowi i wszystkim innym repozytoriom na nim. Limit ogranicza repozytorium jako całość: jego kontenery, `up()` i `down()` z Rediaccfile oraz wolumin RAM.

## Ustawianie limitów

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| Opcja | Znaczenie |
|---|---|
| `--memory-max` | Limit pamięci (`10G`). Po jego osiągnięciu OOM zabija jeden z kontenerów repozytorium. Nic poza repozytorium nie jest zabijane |
| `--memory-high` | Próg dławienia poniżej limitu, powyżej którego system intensywniej odzyskuje pamięć |
| `--cpu-max` | Limit CPU w rdzeniach (`4`, `2.5`) lub w procentach (`250%`) |
| `--io-max` | Limit dysku: dowolny podzbiór z `rbps=`, `wbps=` (bajty na sekundę), `riops=`, `wiops=` (operacje na sekundę) |
| `--pids-max` | Limit procesów |
| `--ram-volume` | Rozmiar woluminu RAM (patrz niżej) |
| `--clear-limits` | Usuwa wszystkie limity i wolumin RAM |
| `--force` | Pozwala ustawić limit pamięci poniżej bieżącego zużycia repozytorium |

- Wartość `max` usuwa pojedynczy limit, na przykład `--memory-max max` lub `--io-max wbps=max`.
- Zmiana obowiązuje dla działającego repozytorium bez restartu.
- Po osiągnięciu limitu zabijany jest tylko kontener z największym procesem. Pozostałe kontenery i wszystkie inne repozytoria działają dalej.
- `rdc machine status` pokazuje zużycie pamięci względem limitu, liczbę procesów zabitych przez OOM i wolumin RAM oraz wymienia każde repozytorium bez limitu pamięci.

## Kto może zmieniać limity

Kontenery repozytorium, Rediaccfile i sesje terminala nie mogą ani odczytać, ani zmienić jego limitów. Agent AI, który zmienia limity repozytorium nadrzędnego, potrzebuje `REDIACC_ALLOW_GRAND_REPO`, tak jak przy dostępie do ścieżki. Przy forku nic nie jest potrzebne.

Fork dziedziczy limity i wolumin RAM repozytorium, z którego powstał, więc fork repozytorium z limitem nigdy nie działa bez limitu.

## Wolumin RAM

`--ram-volume 8G` daje repozytorium dysk w pamięci RAM w `.ram` wewnątrz punktu montowania. Kontenery podłączają ścieżkę w nim tak jak każdą ścieżkę repozytorium, na przykład `./.ram/data:/var/lib/data`.

Jego strony liczą się do limitu pamięci, więc limit musi być co najmniej o 1 GB większy od rozmiaru woluminu. `--memory-max 10G --ram-volume 8G` jest przyjmowane, a `--memory-max 8G --ram-volume 8G` odrzucane.

| Zdarzenie | Co przepada |
|---|---|
| `repo down --unmount`, planowany restart | Wszystko, czego `down()` nie zapisze |
| Awaria, zanik zasilania, nieplanowany restart | Wszystko od ostatniego `down()` |
| Kopia zapasowa lub fork | Wolumin nie jest częścią obrazu. `up()` forka przywraca dane z ostatniego zapisu oryginału |

Gdy wolumin jest zamontowany, `up()` i `down()` otrzymują `REDIACC_RAM_DIR`. Schemat działania: w `up()` przywracaj zapisane dane do `$REDIACC_RAM_DIR` tylko wtedy, gdy brakuje `$REDIACC_RAM_DIR/.restored`, a potem utwórz ten znacznik. W `down()` zatrzymaj usługi, a następnie skopiuj dane do katalogu zapisu w repozytorium.

## Ruch wychodzący forka

`--egress <policy>` określa, do czego fork może łączyć się w sieci: `none`, `registry`, `open` lub lista hostów rozdzielona przecinkami. `--egress-shells bound|exempt` decyduje, czy powłoki terminala i VS Code podlegają tym zasadom.

## Powiązane

- [Repozytoria](/pl/docs/repositories)
- [Pamięć masowa i rozmiar repozytorium](/pl/docs/repositories-storage)
- [Usługi](/pl/docs/services)
