---
title: Spiekbrief voor back-ups
description: "Snel naslagoverzicht van de rdc-opdrachten voor back-up, herstel, bewaarbeleid, planning en migratie."
category: Guides
tags:
  - cli
  - backup
subcategory: cli-tools
order: 3.1
cardGrid: true
language: nl
sourceHash: "22a622101e3c983b"
---

# Spiekbrief voor back-ups

Opdrachten voor snapshots, herstel, bewaarbeleid, planningen en het verplaatsen van repository's tussen machines. Snapshots gaan naar de chunkopslag, waarvoor een accountserver en een repository met licentie nodig zijn. Voer een opdracht uit met `--help` voor alle opties. De algemene opdrachten staan in de [spiekbrief voor de RDC CLI](/nl/docs/rdc-cheat-sheet).

## Snapshots en herstel

| Opdracht | Beschrijving |
|---------|-------------|
| `rdc backup snapshot <repo>` | Een snapshot uploaden: eerst de volledige inventaris, daarna de gewijzigde gegevens |
| `rdc backup snapshot <repo> --dry-run` | Melden wat er zou worden geüpload |
| `rdc backup manifests <repo> -o json` | Opgeslagen snapshots met hun repository en machine tonen |
| `rdc backup browse <repo>` | De bestanden in een repository tonen |
| `rdc backup verify <repo>` | De back-up controleren tegen de chunkopslag |
| `rdc backup usage` | Opgeslagen bytes ten opzichte van het quotum |
| `rdc backup restore <repo>@<machine> --as <name> --at <snapshot-id> -m <machine> --up` | Een snapshot onder een nieuwe naam herstellen en starten |
| `rdc backup snapshots delete <repo> <snapshot-id>` | Eén snapshot verwijderen; de volgende opschoning maakt de gegevens vrij |

## Bewaarbeleid

| Opdracht | Beschrijving |
|---------|-------------|
| `rdc backup retention <repo>` | Het beleid tonen dat voor een repositorylijn wordt afgedwongen |
| `rdc backup retention preview <repo>` | Tonen wat de volgende opschoning zou verwijderen |
| `rdc backup retention set <repo> --keep-daily 7` | Een beleid vastleggen; `--stream <id>` beperkt het tot één stroom |
| `rdc backup retention clear <repo>` | Het beleid verwijderen, zodat elke snapshot wordt bewaard |

## Strategieën en planningen

Een strategie koppelt een bestemming, een planning en een modus. `backup schedule` rolt gekoppelde strategieën als timers uit naar een machine.

| Opdracht | Beschrijving |
|---------|-------------|
| `rdc backup strategy set <name> --destination <name> --cron <expr> --mode <mode> --enable` | Een strategie aanmaken of bijwerken |
| `rdc backup strategy list`, `show <name>`, `remove <name>` | Strategieën bekijken of verwijderen |
| `rdc backup schedule -m <machine>` | Strategieën uitrollen; `--dry-run` toont vooraf de timers |
| `rdc backup run [<name>] -m <machine>` | Strategieën nu uitvoeren |
| `rdc backup status [<name>] -m <machine>` | Toestand van de timers, recente resultaten en repository's waarvan de back-up is gestopt |
| `rdc backup cancel [<name>] -m <machine>` | Lopende back-ups annuleren |

## Repository's verplaatsen tussen machines

| Opdracht | Beschrijving |
|---------|-------------|
| `rdc repo push <repo> --to <machine>` | Als back-upartefact naar een andere machine kopiëren |
| `rdc repo pull <repo>@<machine> --from <machine>` | Van een andere machine ophalen; `--up` start de repository |
| `rdc repo migrate <repo> --to <machine>` | Een repository verplaatsen en DNS bijwerken |
| `--checkpoint` | Bij push, pull of migrate: de geheugentoestand van processen behouden |
| `--provision <provider>` | De bestemming bij een cloudprovider aanmaken |
| `--bwlimit <limit>` | De bandbreedte van de overdracht beperken, bijvoorbeeld `10M` |
| `--skip-dns` | Bij migrate: DNS ongewijzigd laten |

Een gepushte kopie is een back-upartefact. Start die op met `rdc backup restore`.

## Gerelateerd

- [Back-up en herstel](/nl/docs/backup-restore)
- [Back-upbestemmingen](/nl/docs/backup-destinations)
- [Spiekbrief voor de RDC CLI](/nl/docs/rdc-cheat-sheet)
