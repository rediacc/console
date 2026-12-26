---
title: Gränser och kvot för säkerhetskopior
description: Gränser för samtidighet, lagringstid och lagringskvot för säkerhetskopior i Rediacc.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.2
language: sv
sourceHash: "d244d01bbed443e3"
---

# Gränser och kvot för säkerhetskopior

Säkerhetskopior begränsas av regler för samtidighet, av gallringspolicyn och av en lagringskvot per abonnemang.

## Gränser

| Gräns | Värde |
|---|---|
| Ögonblicksbilder per repository | Ingen gräns utöver lagringskvoten. Varje ögonblicksbild återställs fristående |
| Samtidiga ögonblicksbilder av ett repository | 1. En andra körning hoppas över och köas inte. Kör den igen efteråt |
| Samtidiga kalla ögonblicksbilder | 1 per datalager. En andra `rdc backup snapshot --cold` avvisas direkt och stoppar ingenting |
| Hur ofta du säkerhetskopierar | Inget minsta intervall. Begränsa uppladdningshastigheten med `rdc backup strategy set <name> --bwlimit "6M"` |
| Säkerhetskopiering mellan maskiner | Stöds. Målet behöver tillräckligt med plats i datalagret |

## Lagringstid

Ange lagringstiden med `rdc backup retention set` och flaggorna `--keep-last`, `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly` eller `--keep-within`. Lagringstiden tillämpas på serversidan. Förhandsgranska en policy med `rdc backup retention preview`. `rdc backup retention clear` tar bort policyn, och då gäller planens eller serverns standard igen. Varje plan har ett eget tak för de här värdena.

## Lagringskvot

Ögonblicksbilder går till lagringen av datablock hos Rediacc, som mäts per abonnemang i **fysiskt unika lagrade byte**: det som finns kvar efter deduplicering. Ögonblicksbilder som delar data, och repositoryn i samma forkfamilj, räknar dessa data en gång. Kvoten för varje plan finns på [prissidan](/sv/pricing). Ett abonnemang kan ha ett eget avvikande värde, så kontrollera den faktiska siffran:

```bash
rdc backup usage
```

Registrerade konton (gratis) har ingen lagring hos Rediacc och säkerhetskopierar till sitt eget S3-lager.

Kvoten kontrolleras innan data flyttas. En ögonblicksbild som skulle överskrida den nekas när maskinen begär att få ladda upp. Att hamna exakt på kvoten är tillåtet, men en byte över nekas. Uppladdningar som pågår räknas som förbrukade. Att gå över kvoten tar aldrig bort något: nya uppladdningar stoppas och befintliga ögonblicksbilder finns kvar.

## När ett abonnemang löper ut

Lagringen för säkerhetskopior blir skrivskyddad. Befintliga ögonblicksbilder går fortfarande att läsa, och inga nya laddas upp. När en betald plan upphör och kontot går över till Free-planen behålls dina data i minst **30 dagar** och raderas sedan. När ett abonnemang löper ut utan den övergången behålls de i **60 dagar**. En avstängning i sig raderar ingenting. En återbetalning på abonnemanget pausar raderingen.

Kopior mellan maskiner som görs med `rdc repo push` använder inte den här kvoten. De hamnar i målets datalager och begränsas av dess lediga utrymme.

## Relaterat

- [Mål för säkerhetskopior](/sv/docs/backup-destinations)
- [Säkerhetskopiering och återställning](/sv/docs/backup-restore)
- [Gränser och kvoter](/sv/docs/limits)
