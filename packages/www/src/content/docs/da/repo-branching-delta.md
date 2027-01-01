---
title: "Delta-push og delta-pull"
description: "Overfør kun de ændrede blokke i et repository mellem maskiner ved hjælp af en uforanderlig base, der findes i begge ender."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.2
language: da
sourceHash: "d8c930220364651e"
---

# Delta-push og delta-pull

Når den samme uforanderlige base findes på to maskiner, flytter `rdc repo push` og `rdc repo pull` kun de ændrede blokke i stedet for hele det krypterede image. Et repository på 1 GB med få ændrede blokke overføres på få megabyte.

## Automatisk delta

I det normale tilfælde skal du ikke angive noget flag. Efter en fuld push beholder CLI'en det overførte image som en uforanderlig base på begge maskiner og registrerer det. Næste push af det repository sender kun deltaet.

```bash
rdc repo push my-app:work --to backup-1    # first push: full transfer, keeps a base
rdc repo push my-app:work --to backup-1    # later pushes: changed blocks only
```

Skal du pushe en eksisterende fork fuldt ud igen, kræver det `--force`, fordi det erstatter hele imaget.

## Fastlås en base

```bash
rdc repo push my-app:work --to backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --force
```

- `--delta-base <guid>` angiver en uforanderlig commit, der findes på begge maskiner. Den skal være identisk i begge ender, og det garanterer et commit eller en fork med `--immutable`.
- `--strategy <auto|physical|shared>` styrer, hvordan ændrede blokke findes. `auto` er det rigtige i næsten alle tilfælde.
- `pull --force` overskriver et eksisterende lokalt repository.

## Grænser

- Delta-overførsel virker kun mellem maskiner. En push til objektlagring i skyen sender altid hele imaget.
- Basen skal findes og være identisk byte for byte på begge maskiner.

Se en gennemgang i [tutorialen om delta-overførsel](/da/docs/tutorial-delta-transfer).

## Relateret

- [Git-lignende branching](/da/docs/repo-branching)
- [Migrer et repository](/da/docs/repositories-migrate)
