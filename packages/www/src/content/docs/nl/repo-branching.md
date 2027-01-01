---
title: "Branchen zoals in Git"
description: "Behandel forks als git-commits: zet een fork vast als onveranderlijke commit, geef branches een naam, check commits uit in beschrijfbare forks en doorloop de geschiedenis."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41
language: nl
sourceHash: "bc3cbc366cf18cbc"
---

# Branchen zoals in Git

Rediacc maakt van directe forks een geschiedenis zoals in Git. Een **commit** is een bevroren, byte-stabiele fork die niet kan worden aangekoppeld. Een **branch** is een naam die naar een commit verwijst. `rdc repo checkout` maakt van een commit weer een beschrijfbare fork, en `rdc repo merge` voegt twee lijnen van de geschiedenis samen.

De machine bewaart de commits. De lokale CLI-configuratie bewaart de branchnamen, `HEAD` en de reflog, dezelfde verdeling die git maakt tussen objecten en refs.

## Wanneer u het gebruikt

- Zet een fork vast die de moeite van het bewaren waard is, zoals het resultaat van een AI-agent in een fork van productie, en geef die een naam.
- Maak een commit vóór een riskante migratie, zodat u een terugkeerpunt heeft dat niet kan veranderen.
- Vergelijk twee commits met [`rdc repo diff`](/nl/docs/repo-diff).
- Voeg beoordeeld werk weer samen met [`rdc repo merge`](/nl/docs/repo-branching-merge).

Voor een wegwerpkopie is een gewone `rdc repo fork` genoeg. Commits lonen wanneer een toestand een naam verdient of moet worden verzonden.

## Committen

```bash
rdc repo commit my-app:work --message "schema migration applied"
rdc repo commit my-app:work --message "nightly snapshot" --author ci-bot
```

De fork moet aangekoppeld zijn. De commit legt bericht, auteur, tijd en bovenliggende commit vast, en de werkfork gaat ongewijzigd verder. Het committen van een onveranderlijke repository wordt geweigerd: check die eerst uit in een beschrijfbare fork.

## Branch

```bash
rdc repo branch my-app:work --branch staging
```

Dit legt alleen een naam vast in de lokale configuratie. De fork heeft minstens één commit nodig.

## Uitchecken

```bash
rdc repo checkout 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76 --tag rollback-test
rdc repo checkout staging --from my-app:work --tag staging-copy
```

De eerste vorm checkt een commit uit aan de hand van de volledige GUID, die `rdc repo commit` toont. Een ingekorte GUID wordt niet gevonden. Met `--from` is het eerste argument de naam van een branch op die werkfork. Uitchecken gaat vrijwel direct, bij elke repositorygrootte.

## De geschiedenis doorlopen

```bash
rdc repo log my-app:work
rdc repo log my-app:work -o json
```

`log` leest de keten van bovenliggende commits die bij het committen is vastgelegd, zonder iets aan te koppelen, met de nieuwste eerst. Het JSON-resultaat bevat `success`, `start` en een array `entries`. Elke vermelding heeft `guid`, `parent`, `immutable` en, indien ingesteld, `message`, `author` en `committed_at`.

## Onveranderlijke forks

`rdc repo fork --immutable` maakt in één stap een bevroren fork, zonder aparte commit. Dat is handig als basis die op twee machines identiek moet zijn voor [deltaoverdracht](/nl/docs/repo-branching-delta).

```bash
rdc repo fork my-app --tag baseline-v1 --immutable
```

## Beperkingen

- Branchnamen, `HEAD` en de reflog staan in de lokale configuratie, niet op de machine. Een commit pushen verzendt de commit, niet de branchnaam.
- Een commit kan niet worden aangekoppeld. Check hem uit om hem te draaien of te bewerken.
- De geschiedenis is één keten van bovenliggende commits. `log` stopt bij een commit waarvan de metadata op de bevraagde machine ontbreekt.

## Gerelateerd

- [Samenvoegen en opruimen](/nl/docs/repo-branching-merge)
- [Delta-push en delta-pull](/nl/docs/repo-branching-delta)
- [rdc repo diff](/nl/docs/repo-diff)
- [Repository's](/nl/docs/repositories)
- [Tutorial over branchen](/nl/docs/tutorial-branching)
