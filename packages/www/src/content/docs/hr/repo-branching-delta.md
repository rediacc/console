---
title: "Push i pull razlika"
description: "Prenesite samo promijenjene blokove repozitorija između strojeva pomoću nepromjenjive baze prisutne na obje strane."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.2
language: hr
sourceHash: "d8c930220364651e"
---

# Push i pull razlika

Kada na dva stroja postoji ista nepromjenjiva baza, `rdc repo push` i `rdc repo pull` prenose samo promijenjene blokove umjesto cijele šifrirane slike. Za repozitorij od 1 GB s nekoliko promijenjenih blokova prenosi se svega nekoliko megabajta.

## Automatski prijenos razlika

U uobičajenom slučaju nije potrebna nijedna zastavica. Nakon punog pusha CLI zadržava poslanu sliku kao nepromjenjivu bazu na oba stroja i to bilježi. Sljedeći push tog repozitorija šalje samo razliku.

```bash
rdc repo push my-app:work --to backup-1    # first push: full transfer, keeps a base
rdc repo push my-app:work --to backup-1    # later pushes: changed blocks only
```

Za ponovni puni push postojećeg forka potreban je `--force`, jer se time zamjenjuje cijela slika.

## Određivanje baze

```bash
rdc repo push my-app:work --to backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --force
```

- `--delta-base <guid>` određuje nepromjenjivi commit koji postoji na oba stroja. Mora biti identičan na obje strane, što jamči commit ili `--immutable` fork.
- `--strategy <auto|physical|shared>` određuje kako se otkrivaju promijenjeni blokovi. `auto` je ispravan u gotovo svim slučajevima.
- `pull --force` prepisuje postojeći lokalni repozitorij.

## Ograničenja

- Prijenos razlika radi samo između strojeva. Push u objektnu pohranu u oblaku uvijek šalje cijelu sliku.
- Baza mora biti prisutna i identična u svaki bajt na oba stroja.

Radni primjer pogledajte u vodiču [Prijenos razlika](/hr/docs/tutorial-delta-transfer).

## Povezano

- [Grananje kao u Gitu](/hr/docs/repo-branching)
- [Premještanje repozitorija](/hr/docs/repositories-migrate)
