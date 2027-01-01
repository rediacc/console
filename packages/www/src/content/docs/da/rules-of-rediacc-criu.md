---
title: "Regler for live-migrering"
description: "Containeres hukommelse gemmes ikke i denne version: hvad --checkpoint gør, og hvad det betyder for en app."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: da
sourceHash: "a4eab4a6bc4c925a"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Regler for live-migrering

> Hukommelsen i kørende containere bliver hverken gemt eller gendannet i denne version. Alle apps starter fra deres disk.

| Kommando | Virkning |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Afvises i denne version. Appen starter fra sin disk. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Afvises i denne version. Appen starter fra sin disk. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Afvises i denne version. Appen starter fra sin disk. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Afvises i denne version. Appen starter fra sin disk. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | Afvises i denne version. Appen starter fra sin disk. |
| `rdc repo up <repo> --skip-checkpoint` | Ingen virkning i denne version: appen starter altid fra sin disk. |
| `renet hub start --checkpoint` og labelen `rediacc.hub.checkpoint` | Ingen virkning i denne version: en inaktiv container fjernes, og dens arbejdsområde bevares. |
| Labelen `rediacc.checkpoint=true` | Ingen virkning i denne version: den gemmer intet og giver ikke containeren ekstra rettigheder. Det får du besked om, når appen starter. |

## Hvad det betyder for en app

- **Hukommelsen forsvinder ved et stop.** Det, en container kun har i hukommelsen, er væk efter et stop, en flytning eller en start på en anden maskine, og en fork får det ikke med. Gem i et volumen alt, hvad der skal overleve.
- **Forbindelser afbrydes også.** Hver vedvarende forbindelse (databasepuljer, websockets, køer) skal selv oprette forbindelsen igen. Brug biblioteker, der gør det.
- **En kopi af en kørende app** indeholder det, der er på disken i det øjeblik, som efter et strømsvigt. Vil du have en kopi, der indeholder alt, så stop appen først.
- **Rettigheder.** En tjeneste, der selv har brug for en capability som `NET_ADMIN`, angiver den i sin compose-fil med `cap_add`. [Capability-labels](/da/docs/services-privileges#capability-labels) viser, hvilke der accepteres.
- **Genstartspolitikker** styres automatisk. Lad dem være.
- **Adresser.** Opret forbindelse til andre tjenester via tjenestens navn, ikke via Dockers DNS-navne.

## Hukommelse, som en tidligere version har gemt

En app kan stadig have hukommelse liggende, som en tidligere version har gemt. Den næste start bruger den ikke: den lægger den til side i volumenet, og appen starter fra sin disk. Ved starten vises den kommando, der sletter den.

## Relateret

- [Reglerne for Rediacc](/da/docs/rules-of-rediacc)
- [Sikkerhedskopiering og gendannelse](/da/docs/backup-restore)
- [Repositories](/da/docs/repositories)
- [Tutorial om live-migrering](/da/docs/tutorial-live-migration)
