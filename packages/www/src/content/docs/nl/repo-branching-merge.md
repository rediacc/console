---
title: "Commits samenvoegen en opruimen"
description: "Voeg de ene fork of commit samen met een andere zonder een live repository te wijzigen, ruim daarna onbereikbare commits op en controleer de refs."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.1
language: nl
sourceHash: "825a40ffd0b50bf9"
---

# Commits samenvoegen en opruimen

`rdc repo merge` voegt een broncommit of fork samen met een werkfork als doel. Het resultaat wordt in een kopie opgebouwd en daarna omgewisseld, dus een onderbroken merge laat het oorspronkelijke doel intact. `rdc repo gc` en `rdc repo admin fsck` houden de commitopslag netjes. Zie [Branchen zoals in Git](/nl/docs/repo-branching) voor het model achter commits en branches.

## Samenvoegen

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --force
rdc repo merge my-app:feature --from my-app:hotfix --resolve theirs
```

| Optie | Beschrijving |
|---|---|
| `--from <source>` | Broncommit of fork. Verplicht |
| `--force` | Eerst een aangekoppeld of draaiend doel afsluiten en dan samenvoegen. Zonder deze optie wordt zo'n doel geweigerd |
| `--resolve <ours\|theirs>` | Three-way merge per bestand. Bij bestanden die aan beide kanten zijn gewijzigd, blijft de versie van het doel (`ours`) of komt die van de bron (`theirs`) |
| `--base <guid>` | Gemeenschappelijke voorouder voor de three-way merge. Standaard de bovenliggende commit van de broncommit, of de huidige commit van het doel |

Zonder `--resolve` neemt de merge de hele image van de bron over, zodat het doel de bron wordt. Met `--resolve` worden bestanden die maar aan één kant zijn gewijzigd van die kant overgenomen, en bestanden die aan beide kanten zijn gewijzigd volgen de optie. Conflicterende paden worden gemeld:

```
Merged my-app:hotfix into my-app:feature (three-way); 1 conflict(s) resolved --theirs: [config/app.yaml]
```

Het oplossen gebeurt op hele bestanden. Het levert geen hunks op regelniveau of conflictmarkeringen op.

## Onbereikbare commits opruimen

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

Een commit is bereikbaar als een branchtip of `HEAD` er via de keten van bovenliggende commits naartoe leidt. `gc` toont de commits op de machine die geen enkele ref bereikt, en verwijdert ze alleen met `--apply`. Een aangekoppelde commit of een werkfork wordt nooit opgeruimd. Ook de gegevens die bij het promoveren zijn vervangen, worden niet opgeruimd: `gc` toont deze `pre-promote-`-vermeldingen in een aparte lijst, en `rdc repo delete <name>:pre-promote-<date>` verwijdert er een die niet meer nodig is. Schrijf altijd het deel na de dubbele punt: zonder dat deel betekent de naam de app zelf. De opdracht wordt dan geweigerd zolang de configuratie een fork van de app bevat, en anders verwijdert ze de app.

## Refs controleren

```bash
rdc repo admin fsck -m server-1
```

`fsck` leest alleen. De opdracht meldt loshangende refs (een branch of `HEAD` die naar een commit wijst die niet op de machine staat) en verweesde commits (commits die geen ref bereikt). Wilt u verweesde commits verwijderen, bekijk dan eerst de voorvertoning van `rdc repo gc -m server-1` en voeg daarna `--apply` toe.

## Gerelateerd

- [Branchen zoals in Git](/nl/docs/repo-branching)
- [rdc repo diff](/nl/docs/repo-diff)
