---
title: "Push și pull delta"
description: "Transferați între sisteme numai blocurile modificate ale unui depozit, folosind o bază imuabilă prezentă la ambele capete."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.2
language: ro
sourceHash: "d8c930220364651e"
---

# Push și pull delta

Când aceeași bază imuabilă există pe două sisteme, `rdc repo push` și `rdc repo pull` mută numai blocurile modificate, nu întreaga imagine criptată. Un depozit de 1 GB cu câteva blocuri modificate înseamnă un transfer de câțiva megabytes.

## Delta automată

În cazul obișnuit nu este nevoie de nicio opțiune. După un push complet, CLI-ul păstrează imaginea trimisă ca bază imuabilă pe ambele sisteme și o consemnează. Următorul push al acelui depozit trimite numai delta.

```bash
rdc repo push my-app:work --to backup-1    # first push: full transfer, keeps a base
rdc repo push my-app:work --to backup-1    # later pushes: changed blocks only
```

Un nou push complet peste un fork existent necesită `--force`, deoarece înlocuiește întreaga imagine.

## Fixarea unei baze

```bash
rdc repo push my-app:work --to backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --force
```

- `--delta-base <guid>` indică un commit imuabil care există pe ambele sisteme. Trebuie să fie identic la ambele capete, ceea ce garantează un commit sau un fork `--immutable`.
- `--strategy <auto|physical|shared>` controlează modul de detectare a blocurilor modificate. `auto` este potrivit în aproape toate cazurile.
- `pull --force` suprascrie un depozit local existent.

## Limite

- Transferul delta funcționează numai între sisteme. Un push către stocarea de obiecte în cloud trimite întotdeauna imaginea completă.
- Baza trebuie să existe pe ambele sisteme și să fie identică octet cu octet.

Consultați [tutorialul despre transferul delta](/ro/docs/tutorial-delta-transfer) pentru un exemplu complet.

## Pagini conexe

- [Ramificare în stil Git](/ro/docs/repo-branching)
- [Migrarea unui depozit](/ro/docs/repositories-migrate)
