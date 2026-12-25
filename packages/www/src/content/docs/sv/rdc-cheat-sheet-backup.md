---
title: Lathund för säkerhetskopiering
description: "Snabbreferens för rdc-kommandon för säkerhetskopiering, återställning, lagringstid, scheman och migrering."
category: Guides
tags:
  - cli
  - backup
subcategory: cli-tools
order: 3.1
cardGrid: true
language: sv
sourceHash: "22a622101e3c983b"
---

# Lathund för säkerhetskopiering

Kommandon för ögonblicksbilder, återställningar, lagringstid, scheman och flytt av repositoryn mellan maskiner. Ögonblicksbilder går till lagret för datablock, som kräver en kontoserver och ett licensierat repository. Kör vilket kommando som helst med `--help` för att se alla alternativ. De allmänna kommandona finns i [Lathund för RDC CLI](/sv/docs/rdc-cheat-sheet).

## Ögonblicksbilder och återställning

| Kommando | Beskrivning |
|---------|-------------|
| `rdc backup snapshot <repo>` | Ladda upp en ögonblicksbild: full inventering först, därefter ändrade data |
| `rdc backup snapshot <repo> --dry-run` | Rapportera vad som skulle laddas upp |
| `rdc backup manifests <repo> -o json` | Lista sparade ögonblicksbilder med deras repository och maskin |
| `rdc backup browse <repo>` | Lista filerna i ett repository |
| `rdc backup verify <repo>` | Verifiera säkerhetskopian mot lagret för datablock |
| `rdc backup usage` | Lagrade byte jämfört med kvoten |
| `rdc backup restore <repo>@<machine> --as <name> --at <snapshot-id> -m <machine> --up` | Återställ en ögonblicksbild under ett nytt namn och starta den |
| `rdc backup snapshots delete <repo> <snapshot-id>` | Ta bort en ögonblicksbild. Nästa skräpinsamling frigör dess data |

## Lagringstid

| Kommando | Beskrivning |
|---------|-------------|
| `rdc backup retention <repo>` | Visa regeln som tillämpas för ett repository och dess forkar |
| `rdc backup retention preview <repo>` | Visa vad nästa rensning skulle ta bort |
| `rdc backup retention set <repo> --keep-daily 7` | Ange en regel. `--stream <id>` begränsar den till en ström |
| `rdc backup retention clear <repo>` | Ta bort regeln, så att alla ögonblicksbilder behålls |

## Strategier och scheman

En strategi kopplar ihop ett mål, ett schema och ett läge. `backup schedule` driftsätter kopplade strategier på en maskin som timrar.

| Kommando | Beskrivning |
|---------|-------------|
| `rdc backup strategy set <name> --destination <name> --cron <expr> --mode <mode> --enable` | Skapa eller uppdatera en strategi |
| `rdc backup strategy list`, `show <name>`, `remove <name>` | Granska eller ta bort strategier |
| `rdc backup schedule -m <machine>` | Driftsätt strategier. `--dry-run` förhandsgranskar timrarna |
| `rdc backup run [<name>] -m <machine>` | Kör strategier nu |
| `rdc backup status [<name>] -m <machine>` | Timrarnas status, senaste resultat och repositoryn vars säkerhetskopiering har stoppat |
| `rdc backup cancel [<name>] -m <machine>` | Avbryt pågående säkerhetskopieringar |

## Flytta repositoryn mellan maskiner

| Kommando | Beskrivning |
|---------|-------------|
| `rdc repo push <repo> --to <machine>` | Kopiera till en annan maskin som en säkerhetskopiefil |
| `rdc repo pull <repo>@<machine> --from <machine>` | Hämta från en annan maskin. `--up` startar det |
| `rdc repo migrate <repo> --to <machine>` | Flytta ett repository och uppdatera DNS |
| `--checkpoint` | Vid push, pull eller migrate: behåll processernas minnestillstånd |
| `--provision <provider>` | Skapa målet hos en molnleverantör |
| `--bwlimit <limit>` | Begränsa bandbredden för överföringen, till exempel `10M` |
| `--skip-dns` | Vid migrate: lämna DNS oförändrat |

En överförd kopia är en säkerhetskopiefil. Starta den med `rdc backup restore`.

## Relaterat

- [Säkerhetskopiering och återställning](/sv/docs/backup-restore)
- [Mål för säkerhetskopior](/sv/docs/backup-destinations)
- [Lathund för RDC CLI](/sv/docs/rdc-cheat-sheet)
