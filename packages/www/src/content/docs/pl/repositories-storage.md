---
title: "Pamięć masowa i rozmiar repozytorium"
description: "Zmieniaj rozmiar repozytorium, zwracaj zwolnione miejsce do puli poleceniem trim i pozwól maszynie automatycznie powiększać i przycinać repozytoria."
category: "Guides"
tags:
  - repositories
  - storage
subcategory: workloads
order: 4.1
language: pl
sourceHash: "b29fc2faf638eb21"
---

# Pamięć masowa i rozmiar repozytorium

Rozmiar repozytorium to maksimum, a nie przydział: repozytorium zajmuje miejsce w magazynie danych tylko na faktycznie zapisane dane. Do zarządzania nim służą trzy narzędzia: zmiana rozmiaru ustala maksimum, trim oddaje zwolnione bloki do puli, a zasada rozmiaru robi jedno i drugie automatycznie.

## Zmiana rozmiaru

```bash
rdc repo expand my-app --size 5G    # online, grow-only, zero downtime
rdc repo resize my-app --size 20G   # offline, grow or shrink
```

`repo expand` działa przy zamontowanym repozytorium i nie może go zmniejszyć. `repo resize` wymaga wcześniejszego odmontowania repozytorium (`rdc repo down my-app --unmount`).

## Odzyskiwanie miejsca poleceniem trim

Usunięcie plików w repozytorium zwalnia miejsce tylko dla tego repozytorium. `repo trim` zwraca te bloki do wspólnej puli magazynu danych, bez wyłączania i bez przestoju.

```bash
rdc repo trim -m server-1                  # every mounted repository plus the datastore
rdc repo trim my-app                       # one repository
rdc repo trim -m server-1 --report-only    # show reclaimable space, trim nothing
rdc repo trim -m server-1 --docker         # also clear stopped containers, dangling images and build cache
```

- Repozytorium z trwającą kopią zapasową jest pomijane i zgłaszane, ponieważ kopia nadal odwołuje się do jego bloków.
- Drugi trim tuż po pierwszym zgłasza 0 bajtów. Tak ma być.
- `--docker` nigdy nie usuwa otagowanych obrazów. `--docker-volumes` usuwa też nieużywane woluminy, co kasuje dane, i jest dostępne tylko z CLI. `--docker` działa nawet w czasie kopii zapasowej.

Do dokładniejszego czyszczenia pamięci masowej Dockera w repozytorium użyj `rdc repo prune` (przebieg próbny, dopóki nie dodasz `--apply`).

## Zasady automatycznego rozmiaru

Zasady włączają automatyczne powiększanie bez wyłączania i zaplanowane trim. Maszyna stosuje je co kilka minut.

```bash
rdc repo policy set -m server-1 --auto-trim true                       # machine-wide default
rdc repo policy set my-app --auto-grow true --max-quota 50G            # per repository
rdc repo policy get my-app                                             # stored and effective policy
```

| Opcja | Znaczenie | Domyślnie |
|---|---|---|
| `--auto-grow` | Powiększaj bez wyłączania, gdy system plików przekroczy próg | wyłączone |
| `--max-quota` | Górna granica automatycznego powiększania. Wymagana z `--auto-grow`: jej ustawienie to zgoda na przydzielenie więcej, niż ma pula | brak |
| `--grow-threshold` | Procent zajętości systemu plików, który wywołuje powiększenie | 85 |
| `--grow-step` | Przyrost na jeden krok: bezwzględny (`10G`) lub procentowy (`20%`) | 20% |
| `--grow-when-free-bytes` | Powiększaj także, gdy wolne miejsce spadnie poniżej tego rozmiaru | wyłączone |
| `--auto-trim` | Uruchamiaj zaplanowane trim | wyłączone |
| `--trim-interval` | Minimalna liczba godzin między trim | 24 |

Zabezpieczenia:

- Automatyczne powiększanie nie następuje, gdy wolne miejsce w puli jest poniżej rezerwy.
- Automatyczne powiększanie robi przerwę między dwoma powiększeniami tego samego repozytorium i nigdy nie przekracza `--max-quota`.
- Nic nie zmniejsza się automatycznie. Zmniejszenie maksimum to nadal ręczne `repo resize` przy odmontowanym repozytorium.
- Ustawienie dla repozytorium ma pierwszeństwo przed domyślnym dla maszyny, a kolejne `policy set` zmienia tylko podane opcje.

To samo polecenie ustawia [limity zasobów](/pl/docs/repositories-limits).

## Powiązane

- [Repozytoria](/pl/docs/repositories)
- [Czyszczenie](/pl/docs/pruning)
- [Monitorowanie](/pl/docs/monitoring)
