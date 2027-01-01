---
title: "Delta-push en delta-pull"
description: "Zet alleen de gewijzigde blokken van een repository over tussen machines, met een onveranderlijke basis die aan beide kanten aanwezig is."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.2
language: nl
sourceHash: "d8c930220364651e"
---

# Delta-push en delta-pull

Als dezelfde onveranderlijke basis op twee machines bestaat, verplaatsen `rdc repo push` en `rdc repo pull` alleen de gewijzigde blokken in plaats van de hele versleutelde image. Een repository van 1 GB met een paar gewijzigde blokken wordt in megabytes overgezet.

## Automatische delta

In het normale geval is geen optie nodig. Na een volledige push bewaart de CLI de gepushte image op beide machines als onveranderlijke basis en legt dit vast. De volgende push van die repository verzendt alleen de delta.

```bash
rdc repo push my-app:work --to backup-1    # first push: full transfer, keeps a base
rdc repo push my-app:work --to backup-1    # later pushes: changed blocks only
```

Om een bestaande fork opnieuw volledig te pushen is `--force` nodig, omdat dit de hele image vervangt.

## Een basis vastzetten

```bash
rdc repo push my-app:work --to backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --force
```

- `--delta-base <guid>` noemt een onveranderlijke commit die op beide machines bestaat. Deze moet aan beide kanten identiek zijn, wat een commit of een `--immutable`-fork garandeert.
- `--strategy <auto|physical|shared>` bepaalt hoe gewijzigde blokken worden gevonden. `auto` is in bijna alle gevallen juist.
- `pull --force` overschrijft een bestaande lokale repository.

## Beperkingen

- Delta-overdracht werkt alleen tussen machines. Een push naar objectopslag in de cloud verzendt altijd de volledige image.
- De basis moet op beide machines aanwezig en byte voor byte identiek zijn.

Zie de [tutorial over deltaoverdracht](/nl/docs/tutorial-delta-transfer) voor een uitgewerkt voorbeeld.

## Gerelateerd

- [Branchen zoals in Git](/nl/docs/repo-branching)
- [Een repository migreren](/nl/docs/repositories-migrate)
