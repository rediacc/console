---
title: "Regler för livemigrering"
description: "Vad rdc gör med --checkpoint och --skip-checkpoint i den här versionen, och vad flaggan har krävt hittills."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: sv
sourceHash: "9bf150bef905c00f"
---

# Regler för livemigrering

> `--checkpoint` accepteras inte i den här versionen. Appen startar från sin disk. Den här sidan beskriver sådant som kan komma tillbaka i en senare version.

| Kommando | Effekt |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Nekas i den här versionen. Appen startar från sin disk. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Nekas i den här versionen. Appen startar från sin disk. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Nekas i den här versionen. Appen startar från sin disk. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Nekas i den här versionen. Appen startar från sin disk. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | Nekas i den här versionen. Appen startar från sin disk. |
| `rdc repo up <repo> --skip-checkpoint` | Ingen effekt i den här versionen: appen startar alltid från sin disk. |

## I en senare version

Flaggan kan komma tillbaka i en senare version. Det här har den krävt hittills.

Kontrollpunkter och återställning (CRIU) sparar minnestillståndet i containrar som körs så att de fortsätter där de stannade, på samma maskin eller på en annan. Funktionen slås på per container, och applikationerna måste klara att anslutningar bryts vid en återställning.

### Slå på med en etikett

Lägg till `rediacc.checkpoint=true` på varje container vars processtillstånd ska bevaras. Containrar utan etiketten, till exempel databaser och cachar, startar om från början och återhämtar sig med sina egna mekanismer (en write-ahead-logg eller en append-only-fil). CRIU installeras av `rdc machine setup`.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

Ange inte CRIU-behörigheter (capabilities) för hand. `renet compose` lägger till det minsta som en märkt container behöver: en liten uppsättning extra capabilities, ingen begränsning från AppArmor och värdens användarnamnrymd. Containrar utan etiketten behåller den striktare standardinställningen. Dockers standardprofil för seccomp gäller fortfarande.

### Flöden för kontrollpunkter

`repo up` återställer data från kontrollpunkter automatiskt när det finns sådana. Minnesavbildningen läggs tillbaka bara om inget har körts på disken sedan den togs. Annars startar appen från sin disk, och rdc talar om det. Återställningen följer `depends_on` i compose: databaserna startar och blir friska först, därefter återställs de märkta applikationscontainrarna.

Återställda processer som har kvar originalets adresser når i stället forkens egna tjänster, så de använder forkens data och aldrig originalets.

### Skriv applikationer som klarar en återställning

- **TCP-anslutningar är inaktuella efter en återställning.** Inget flöde som stöds bevarar öppna anslutningar, så varje beständig anslutning (databaspooler, websockets, köer) måste hantera `ECONNRESET` och ansluta igen.
- Använd bibliotek för anslutningspooler som återansluter automatiskt.
- Lägg in ett skyddsnät för fel från inaktuella sockets som uppstår inne i bibliotek, till exempel en hanterare för `uncaughtException` i Node.js.
- Rör inte omstartspolicyerna. De hanteras automatiskt.
- Anslut till andra tjänster med tjänstens namn, inte med Dockers DNS-namn.

[Heartbeat-mallen](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat) är en referensimplementation.

### Gränser för kontrollpunkter och återställning

Kontrollpunkter har följande begränsningar:

- **Kärna.** Linux 6.1 eller senare på båda maskinerna.
- **Värdnätverk.** Det går inte att skapa en kontrollpunkt för containrar med anpassade nätverkskonfigurationer.
- **Minne.** Kontrollpunkten är lika stor som processens minne i RAM. En process som cachar 4 GB ger en kontrollpunkt på 4 GB.
- **Fork i drift på samma maskin.** `rdc repo fork <name> --tag <tag> --checkpoint` följt av `rdc repo up` fungerar medan originalet körs. Återställda processer styrs om från originalets adresser till forkens egna, och den första återanvändningen av en återställd TCP-anslutning misslyckas ändå.

## Relaterat

- [Rediaccs regler](/sv/docs/rules-of-rediacc)
- [Säkerhetskopiering och återställning](/sv/docs/backup-restore)
- [Repositoryn](/sv/docs/repositories)
- [Handledning om livemigrering](/sv/docs/tutorial-live-migration)
