---
title: "Przyrostowe push i pull"
description: "Przesyłaj między maszynami tylko zmienione bloki repozytorium, korzystając z niezmiennej bazy obecnej po obu stronach."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.2
language: pl
sourceHash: "d8c930220364651e"
---

# Przyrostowe push i pull

Gdy ta sama niezmienna baza istnieje na dwóch maszynach, `rdc repo push` i `rdc repo pull` przenoszą tylko zmienione bloki zamiast całego zaszyfrowanego obrazu. Dla repozytorium o rozmiarze 1 GB z kilkoma zmienionymi blokami przesyłane są zaledwie megabajty.

## Automatyczny przyrost

W zwykłym przypadku nie potrzeba żadnej opcji. Po pełnym push CLI zachowuje przesłany obraz jako niezmienną bazę na obu maszynach i ją zapamiętuje. Następny push tego repozytorium przesyła tylko różnicę.

```bash
rdc repo push my-app:work --to backup-1    # first push: full transfer, keeps a base
rdc repo push my-app:work --to backup-1    # later pushes: changed blocks only
```

Ponowne pełne przesłanie istniejącego forka wymaga `--force`, ponieważ zastępuje cały obraz.

## Wskaż bazę

```bash
rdc repo push my-app:work --to backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --force
```

- `--delta-base <guid>` wskazuje niezmienny commit, który istnieje na obu maszynach. Musi być identyczny po obu stronach, co gwarantuje commit lub fork utworzony z `--immutable`.
- `--strategy <auto|physical|shared>` określa sposób wykrywania zmienionych bloków. `auto` jest właściwe w prawie wszystkich przypadkach.
- `pull --force` nadpisuje istniejące lokalne repozytorium.

## Ograniczenia

- Przesyłanie przyrostowe działa tylko między maszynami. Push do chmurowego magazynu obiektów zawsze wysyła pełny obraz.
- Baza musi być obecna i identyczna co do bajta na obu maszynach.

Przykład krok po kroku znajdziesz w [samouczku przesyłania przyrostowego](/pl/docs/tutorial-delta-transfer).

## Powiązane

- [Gałęzie jak w Git](/pl/docs/repo-branching)
- [Migracja repozytorium](/pl/docs/repositories-migrate)
