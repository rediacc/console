---
title: Snydeark til sikkerhedskopiering
description: "Hurtig oversigt over rdc-kommandoer til sikkerhedskopiering, gendannelse, opbevaring, tidsplaner og migrering."
category: Guides
tags:
  - cli
  - backup
subcategory: cli-tools
order: 3.1
cardGrid: true
language: da
sourceHash: "22a622101e3c983b"
---

# Snydeark til sikkerhedskopiering

Kommandoer til snapshots, gendannelser, opbevaring, tidsplaner og flytning af repositories mellem maskiner. Snapshots sendes til chunklageret, som kræver en kontoserver og et repository med licens. Kør en kommando med `--help` for at se alle valgmuligheder. De generelle kommandoer står på [Snydearket til rdc-CLI'en](/da/docs/rdc-cheat-sheet).

## Snapshots og gendannelse

| Kommando | Beskrivelse |
|---------|-------------|
| `rdc backup snapshot <repo>` | Upload et snapshot: først en fuld fortegnelse, derefter ændrede data |
| `rdc backup snapshot <repo> --dry-run` | Rapportér, hvad der ville blive uploadet |
| `rdc backup manifests <repo> -o json` | Vis gemte snapshots med deres repository og maskine |
| `rdc backup browse <repo>` | Vis de filer, et repository indeholder |
| `rdc backup verify <repo>` | Verificer sikkerhedskopien mod chunklageret |
| `rdc backup usage` | Gemte bytes i forhold til kvoten |
| `rdc backup restore <repo>@<machine> --as <name> --at <snapshot-id> -m <machine> --up` | Gendan et snapshot under et nyt navn, og start det |
| `rdc backup snapshots delete <repo> <snapshot-id>` | Slet ét snapshot. Næste oprydning frigiver dets data |

## Opbevaring

| Kommando | Beskrivelse |
|---------|-------------|
| `rdc backup retention <repo>` | Vis den politik, der håndhæves for en repository-linje |
| `rdc backup retention preview <repo>` | Vis, hvad næste gennemløb ville slette |
| `rdc backup retention set <repo> --keep-daily 7` | Angiv en politik. `--stream <id>` begrænser den til én strøm |
| `rdc backup retention clear <repo>` | Fjern politikken, så alle snapshots bevares |

## Strategier og tidsplaner

En strategi binder en destination, en tidsplan og en tilstand sammen. `backup schedule` udruller tilknyttede strategier til en maskine som timere.

| Kommando | Beskrivelse |
|---------|-------------|
| `rdc backup strategy set <name> --destination <name> --cron <expr> --mode <mode> --enable` | Opret eller opdater en strategi |
| `rdc backup strategy list`, `show <name>`, `remove <name>` | Vis eller slet strategier |
| `rdc backup schedule -m <machine>` | Udrul strategier. `--dry-run` forhåndsviser timerne |
| `rdc backup run [<name>] -m <machine>` | Kør strategier nu |
| `rdc backup status [<name>] -m <machine>` | Timernes tilstand, seneste resultater og repositories, hvis sikkerhedskopiering er stoppet |
| `rdc backup cancel [<name>] -m <machine>` | Annuller kørende sikkerhedskopieringer |

## Flyt repositories mellem maskiner

| Kommando | Beskrivelse |
|---------|-------------|
| `rdc repo push <repo> --to <machine>` | Kopiér til en anden maskine som backupartefakt |
| `rdc repo pull <repo>@<machine> --from <machine>` | Hent fra en anden maskine. `--up` starter det |
| `rdc repo migrate <repo> --to <machine>` | Flyt et repository, og opdater DNS |
| `--checkpoint` | Ved push, pull eller migrate: bevar processernes hukommelsestilstand |
| `--provision <provider>` | Opret destinationen hos en cloududbyder |
| `--bwlimit <limit>` | Begræns overførslens båndbredde, for eksempel `10M` |
| `--skip-dns` | Ved migrate: lad DNS være uændret |

En kopi sendt med push er et backupartefakt. Start den med `rdc backup restore`.

## Relateret

- [Sikkerhedskopiering og gendannelse](/da/docs/backup-restore)
- [Destinationer for sikkerhedskopier](/da/docs/backup-destinations)
- [Snydeark til rdc-CLI'en](/da/docs/rdc-cheat-sheet)
