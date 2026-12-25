---
title: "Slå ihop och städa commits"
description: "Slå ihop en fork eller commit med en annan utan att ändra ett repository som körs, rensa sedan bort onåbara commits och kontrollera referenser."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.1
language: sv
sourceHash: "825a40ffd0b50bf9"
---

# Slå ihop och städa commits

`rdc repo merge` för in en källcommit eller fork i en arbetsfork, som är målet. Resultatet byggs i en kopia och byts sedan in, så en avbruten sammanslagning lämnar det ursprungliga målet intakt. `rdc repo gc` och `rdc repo admin fsck` håller ordning i commit-lagret. Modellen bakom commits och grenar beskrivs i [Git-liknande förgrening](/sv/docs/repo-branching).

## Sammanslagning

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --force
rdc repo merge my-app:feature --from my-app:hotfix --resolve theirs
```

| Alternativ | Beskrivning |
|---|---|
| `--from <source>` | Käll-commit eller fork. Obligatoriskt |
| `--force` | Stäng först av ett mål som är monterat eller körs, och slå sedan ihop. Utan detta avvisas ett sådant mål |
| `--resolve <ours\|theirs>` | Trevägssammanslagning fil för fil. Filer som ändrats på båda sidor behåller målets version (`ours`) eller tar källans (`theirs`) |
| `--base <guid>` | Gemensam förfader för trevägssammanslagningen. Standard är källcommitens föräldracommit eller målets aktuella commit |

Utan `--resolve` tar sammanslagningen hela källavbildningen, så målet blir en kopia av källan. Med `--resolve` hämtas filer som bara ändrats på en sida från den sidan, och filer som ändrats på båda följer flaggan. Sökvägar med konflikt rapporteras:

```
Merged my-app:hotfix into my-app:feature (three-way); 1 conflict(s) resolved --theirs: [config/app.yaml]
```

Konflikter löses för hela filer. Det blir inga radvisa block eller konfliktmarkörer.

## Rensa bort onåbara commits

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

En commit är nåbar när en grenspets eller `HEAD` leder till den genom föräldrakedjan. `gc` listar de commits på maskinen som ingen referens når och tar bort dem endast med `--apply`. En monterad commit eller en arbetsfork rensas aldrig bort. Inte heller den data som en befordran har ersatt rensas bort: `gc` listar de `pre-promote-`-posterna separat, och `rdc repo delete <name>:pre-promote-<date>` tar bort en som inte längre behövs. Skriv alltid delen efter kolonet: utan den betyder namnet själva appen. Kommandot nekas då så länge konfigurationen innehåller en fork av appen, och annars tar det bort appen.

## Kontrollera referenser

```bash
rdc repo admin fsck -m server-1
```

`fsck` läser bara. Kommandot rapporterar hängande referenser (en gren eller `HEAD` som pekar på en commit som inte finns på maskinen) och övergivna commits (commits som ingen referens når). Vill du ta bort övergivna commits, titta först på förhandsvisningen från `rdc repo gc -m server-1` och lägg sedan till `--apply`.

## Relaterat

- [Git-liknande förgrening](/sv/docs/repo-branching)
- [rdc repo diff](/sv/docs/repo-diff)
