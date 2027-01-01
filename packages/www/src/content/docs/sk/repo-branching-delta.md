---
title: "Rozdielový push a pull"
description: "Prenášajte medzi strojmi iba zmenené bloky repozitára pomocou nemenného základu, ktorý je na oboch stranách."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.2
language: sk
sourceHash: "d8c930220364651e"
---

# Rozdielový push a pull

Keď je na dvoch strojoch rovnaký nemenný základ, `rdc repo push` a `rdc repo pull` presúvajú iba zmenené bloky namiesto celého zašifrovaného obrazu. Pri repozitári s veľkosťou 1 GB a niekoľkými zmenenými blokmi sa prenesú iba megabajty.

## Automatický rozdielový prenos

V bežnom prípade netreba žiadny prepínač. Po úplnom push si CLI ponechá odoslaný obraz ako nemenný základ na oboch strojoch a zaznamená ho. Ďalší push toho istého repozitára pošle iba rozdiel.

```bash
rdc repo push my-app:work --to backup-1    # first push: full transfer, keeps a base
rdc repo push my-app:work --to backup-1    # later pushes: changed blocks only
```

Opätovný úplný push existujúceho forku vyžaduje `--force`, pretože nahradí celý obraz.

## Pevne zvolený základ

```bash
rdc repo push my-app:work --to backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --force
```

- `--delta-base <guid>` určuje nemenný commit, ktorý existuje na oboch strojoch. Na oboch stranách musí byť identický, čo zaručuje commit alebo fork s `--immutable`.
- `--strategy <auto|physical|shared>` určuje, ako sa zisťujú zmenené bloky. `auto` je správna voľba takmer vždy.
- `pull --force` prepíše existujúci lokálny repozitár.

## Obmedzenia

- Rozdielový prenos funguje iba medzi strojmi. Push do cloudového objektového úložiska vždy posiela celý obraz.
- Základ musí byť na oboch strojoch a zhodovať sa bajt po bajte.

Celý postup s ukážkou nájdete v [tutoriáli o rozdielovom prenose](/sk/docs/tutorial-delta-transfer).

## Súvisiace

- [Vetvenie ako v Gite](/sk/docs/repo-branching)
- [Migrácia repozitára](/sk/docs/repositories-migrate)
