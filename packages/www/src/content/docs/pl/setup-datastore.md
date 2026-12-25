---
title: "Magazyny danych"
description: "Dobierz rozmiar, powiększ i wybierz backend puli pamięci masowej, w której leżą zaszyfrowane repozytoria."
category: "Guides"
tags:
  - getting-started
  - storage
subcategory: setup
order: 3.1
language: pl
sourceHash: "8b5c69a747065ee2"
---

# Magazyny danych

Magazyn danych to pula pamięci masowej na maszynie, w której leżą jej zaszyfrowane repozytoria. `rdc machine setup` domyślnie tworzy lokalny magazyn danych na własnym dysku serwera. Taki backend wystarcza w prawie każdym wdrożeniu na jednej maszynie i nie wymaga niczego poza serwerem.

## Rozmiar magazynu danych

`--datastore-size` w `rdc machine setup` przyjmuje procent dostępnego dysku (`95%`, domyślnie) lub rozmiar bezwzględny, na przykład `50G` albo `1T`. Rozmiar każdego repozytorium ustawiasz osobno przy `repo create` i możesz go zwiększyć podczas działania, więc nie musisz przydzielać z dużym zapasem.

Sprawdź wolne miejsce na maszynie:

```bash
rdc machine status server-1 --system
```

## Powiększanie magazynu danych

Zmień rozmiar w trakcie działania, podając nazwę magazynu, którą wyświetla `rdc datastore list`:

```bash
rdc datastore resize ds-server-1 --size 200G
```

Woluminy repozytoriów wewnątrz magazynu danych powiększa się osobno poleceniem `rdc repo expand` (działające) lub `rdc repo resize` (zatrzymane).

## Ceph jako współdzielona pamięć masowa

Jeśli potrzebujesz współdzielonej lub skalowanej poziomo pamięci masowej, utwórz magazyn danych na zewnętrznym klastrze Ceph. Magazyn leży na obrazie blokowym Ceph (RBD), można go przenosić między maszynami, a forki na nim są tak samo szybkie jak na magazynie lokalnym.

```bash
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image datastore-server1 --size 100G
```

| Opcja | Opis |
|--------|-------------|
| `--backend <type>` | `local` (na własnym dysku maszyny, zostaje na maszynie) lub `rbd` (Ceph, można przenosić między maszynami) |
| `--pool <name>` | Pula Ceph, domyślnie `rbd` |
| `--image <name>` | Nazwa obrazu RBD, domyślnie nazwa magazynu danych |
| `--cluster <name>` | Wiąże magazyn danych z klastrem Kubernetes; zawiera wtedy tylko repozytoria Kubernetes |

W konfiguracji zapisane są tylko nazwy puli i obrazu. Pliki keyring Ceph pozostają na maszynach.

## Tworzenie repozytorium na wskazanym magazynie danych

```bash
rdc repo create my-app --datastore ds-server-1 --size 10G
```

## Przenoszenie lub wycofywanie magazynu danych

| Zadanie | Polecenie |
|------|---------|
| Pokaż stan | `rdc datastore status <datastore>` |
| Podłącz do innej maszyny | `rdc datastore attach <datastore> --to <machine>` |
| Odłącz od maszyny | `rdc datastore detach <datastore>` |
| Zrób fork magazynu danych | `rdc datastore fork <datastore> --tag <tag>` |
| Usuń | `rdc datastore delete <datastore>` |

## Powiązane

- [Konfiguracja maszyny](/pl/docs/setup): start w trzech poleceniach
- [Architektura](/pl/docs/architecture): porównanie obu backendów
- [Kubernetes](/pl/docs/kubernetes): klastry i trwałe woluminy
- [Repozytoria](/pl/docs/repositories): tworzenie i zmiana rozmiaru repozytoriów
