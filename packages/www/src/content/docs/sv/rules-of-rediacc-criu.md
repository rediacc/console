---
title: "Regler för livemigrering"
description: "Märk containrar för kontrollpunkt och återställning och skriv applikationer som klarar en återställning."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: sv
sourceHash: "2ad4f41271fe5115"
---

# Regler för livemigrering

Kontrollpunkter och återställning (CRIU) sparar minnestillståndet i containrar som körs så att de fortsätter där de stannade, på samma maskin eller på en annan. Funktionen slås på per container, och applikationerna måste klara att anslutningar bryts vid en återställning.

## Slå på med en etikett

Lägg till `rediacc.checkpoint=true` på varje container vars processtillstånd ska bevaras. Containrar utan etiketten, till exempel databaser och cachar, startar om från början och återhämtar sig med sina egna mekanismer (en write-ahead-logg eller en append-only-fil). CRIU installeras av `rdc machine setup`.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

Ange inte CRIU-behörigheter (capabilities) för hand. `renet compose` lägger till det minsta som en märkt container behöver: en liten uppsättning extra capabilities, ingen begränsning från AppArmor och värdens användarnamnrymd. Containrar utan etiketten behåller den striktare standardinställningen. Dockers standardprofil för seccomp gäller fortfarande.

## Flöden för kontrollpunkter

| Kommando | Effekt |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Sparar processtillståndet före stoppet. Nästa `repo up` återställer det. Det här är huvudflödet på samma maskin. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Sparar minnes- och disktillståndet för märkta containrar och överför volymen. Återställ på målet. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Klonar tillståndet från originalet som körs till en fork. Forkens `repo up` återställer det medan originalet fortsätter att köras. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Flyttar ett repository med dess processtillstånd. |
| `rdc repo up <repo> --skip-checkpoint` | Ignorerar sparat tillstånd och startar om från början. |

`repo up` återställer data från kontrollpunkter automatiskt när det finns sådana. Återställningen följer `depends_on` i compose: databaserna startar och blir friska först, därefter återställs de märkta applikationscontainrarna.

Återställda processer som har kvar originalets adresser når i stället forkens egna tjänster, så de använder forkens data och aldrig originalets.

## Skriv applikationer som klarar en återställning

- **TCP-anslutningar är inaktuella efter en återställning.** Inget flöde som stöds bevarar öppna anslutningar, så varje beständig anslutning (databaspooler, websockets, köer) måste hantera `ECONNRESET` och ansluta igen.
- Använd bibliotek för anslutningspooler som återansluter automatiskt.
- Lägg in ett skyddsnät för fel från inaktuella sockets som uppstår inne i bibliotek, till exempel en hanterare för `uncaughtException` i Node.js.
- Rör inte omstartspolicyerna. De hanteras automatiskt.
- Anslut till andra tjänster med tjänstens namn, inte med Dockers DNS-namn.

[Heartbeat-mallen](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat) är en referensimplementation.

## Relaterat

- [Rediaccs regler](/sv/docs/rules-of-rediacc)
- [Säkerhetskopiering och återställning](/sv/docs/backup-restore)
- [Repositoryn](/sv/docs/repositories)
- [Handledning om livemigrering](/sv/docs/tutorial-live-migration)
