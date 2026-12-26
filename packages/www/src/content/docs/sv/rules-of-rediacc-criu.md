---
title: "Regler för livemigrering"
description: "Containrarnas minne sparas inte i den här versionen: vad --checkpoint gör, och vad det innebär för en app."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: sv
sourceHash: "a4eab4a6bc4c925a"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Regler för livemigrering

> Minnet i containrar som körs varken sparas eller läggs tillbaka i den här versionen. Varje app startar från sin disk.

| Kommando | Effekt |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Nekas i den här versionen. Appen startar från sin disk. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Nekas i den här versionen. Appen startar från sin disk. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Nekas i den här versionen. Appen startar från sin disk. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Nekas i den här versionen. Appen startar från sin disk. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | Nekas i den här versionen. Appen startar från sin disk. |
| `rdc repo up <repo> --skip-checkpoint` | Ingen effekt i den här versionen: appen startar alltid från sin disk. |
| `renet hub start --checkpoint` och etiketten `rediacc.hub.checkpoint` | Ingen effekt i den här versionen: en inaktiv container tas bort och dess arbetsyta finns kvar. |
| Etiketten `rediacc.checkpoint=true` | Ingen effekt i den här versionen: den sparar ingenting och ger containern inga extra rättigheter. Det meddelas när appen startar. |

## Vad det innebär för en app

- **Minnet försvinner vid ett stopp.** Det som en container bara har i minnet är borta efter ett stopp, en flytt eller en start på en annan maskin, och en fork får det inte. Spara det som måste finnas kvar i en volym.
- **Även anslutningar bryts.** Varje beständig anslutning (databaspooler, websockets, köer) måste själv ansluta igen. Använd bibliotek som gör det.
- **En kopia av en app som körs** innehåller det som finns på disken i det ögonblicket, som efter ett strömavbrott. Vill du ha en kopia som innehåller allt, stoppa appen först.
- **Rättigheter.** En tjänst som själv behöver en capability som `NET_ADMIN` anger den i sin compose-fil med `cap_add`. Vilka som accepteras står under [Etiketter för capabilities](/sv/docs/services-privileges#capability-labels).
- **Omstartspolicyerna** hanteras automatiskt. Rör dem inte.
- **Adresser.** Anslut till andra tjänster med tjänstens namn, inte med Dockers DNS-namn.

## Minne som en tidigare version har sparat

En app kan fortfarande ha minne kvar som en tidigare version har sparat. Nästa start använder det inte: den lägger det åt sidan i volymen, och appen startar från sin disk. Vid starten anges kommandot som raderar det.

## Relaterat

- [Rediaccs regler](/sv/docs/rules-of-rediacc)
- [Säkerhetskopiering och återställning](/sv/docs/backup-restore)
- [Repositoryn](/sv/docs/repositories)
- [Handledning om livemigrering](/sv/docs/tutorial-live-migration)
