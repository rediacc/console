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
sourceHash: "b56c2d2afe204f83"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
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

Rozmiar dodatkowego lokalnego magazynu danych, czyli takiego, który wyświetla `rdc datastore list`, zmienia się po zatrzymaniu. Zatrzymaj jego repozytoria, odłącz go, zmień rozmiar i podłącz ponownie:

```bash
rdc datastore detach ds-server-1
rdc datastore resize ds-server-1 --size 200G
rdc datastore attach ds-server-1 --to server-1
```

Jeśli zmiana rozmiaru zostanie przerwana, uruchom to samo polecenie jeszcze raz. Dokończy to, co zostało.

Magazyn danych na Ceph można tylko powiększać i powiększa się go, gdy jest podłączony. Uruchom to na maszynie, która go trzyma:

```bash
sudo renet datastore expand --name ds-server-1 --size 200G
```

Magazynu danych, który tworzy `rdc machine setup`, nie ma na tej liście. Powiększ go w trakcie używania, na samej maszynie:

```bash
sudo renet datastore expand --path /mnt/rediacc --size 200G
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
| Przejmij po maszynie, której już nie ma | `rdc datastore attach <datastore> --to <machine> --force` |
| Odłącz od maszyny | `rdc datastore detach <datastore>` |
| Zrób fork magazynu danych | `rdc datastore fork <datastore> --tag <tag>` |
| Usuń | `rdc datastore delete <datastore>` |

Magazyn danych na Ceph należy w danej chwili do jednej maszyny. `--force` odcina starą maszynę, a gdy ona wróci, zostawia magazyn danych w spokoju. Wymaga to aktualnej wersji na każdej maszynie, która korzysta z magazynu danych: zaktualizuj każdą poleceniem `rdc machine setup <machine>` i raz ją uruchom ponownie. Starsza wersja nie wie, do kogo należy magazyn danych, i może zamontować go drugi raz, co niszczy dane. Używa też jednego połączenia Ceph dla wszystkich swoich magazynów danych, więc odcięcie jej od jednego zatrzymuje także pozostałe.

Gdy żadna maszyna nie jest zapisana jako właściciel, magazynu danych mogła ostatnio używać starsza wersja i samo `--force` zostaje odrzucone. Dodaj `--old-machine-is-gone` tylko wtedy, gdy tamta maszyna pozostaje wyłączona lub nigdy więcej nie uruchomi swojej starej wersji. Forka nie można przejąć po maszynie, której już nie ma: utwórz nowy fork z jego oryginału.

Klucz Ceph każdej maszyny potrzebuje uprawnień (caps) `mon 'profile rbd'` i `osd 'profile rbd pool=<pool>'`. Z węższym kluczem magazyn danych po restarcie pozostaje odłączony, a `--force` zostaje odrzucone.

## Powiązane

- [Konfiguracja maszyny](/pl/docs/setup): start w trzech poleceniach
- [Architektura](/pl/docs/architecture): porównanie obu backendów
- [Kubernetes](/pl/docs/kubernetes): klastry i trwałe woluminy
- [Repozytoria](/pl/docs/repositories): tworzenie i zmiana rozmiaru repozytoriów
