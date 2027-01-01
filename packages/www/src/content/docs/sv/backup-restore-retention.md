---
title: Lagringstid och lagring för säkerhetskopior
description: Ange hur mycket historik av ögonblicksbilder som ska sparas, fördröj begäranden som raderar data och läs av aktiv och väntande lagring.
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.4
language: sv
sourceHash: "5ef695053596d4e2"
sourceCommit: "2b7e2262646f40d6290054e42390a0b76cbdde64"
---

# Lagringstid och lagring för säkerhetskopior

Servern tillämpar lagringstiden på lagret för datablock, så du behöver ingen gallring på klientsidan. En policy hör till en repositoryfamilj: ett repository och dess forkar delar en historik, och en policy som ställs in på namnet gäller för hela familjen. Varje säkerhetskopieringsström (ett repository på en maskin) skyddas dessutom för sig, så att gallringen aldrig tar bort en ströms nyaste ögonblicksbilder eller dess aktuella förankring, och en fork som gallrar sin historik kan inte förbruka en annan ströms miniminivå.

Om ingen policy är angiven gäller ett standardvärde från servern eller planen.

## Ange en policy

```bash
rdc backup retention my-app
rdc backup retention preview my-app
rdc backup retention set my-app --keep-daily 7 --keep-weekly 4 --keep-monthly 6
rdc backup retention set my-app --stream <stream-id> --keep-last 3
rdc backup retention clear my-app
```

1. Läs av den policy som gäller och varifrån den kommer med `rdc backup retention my-app`. Utan namn listar kommandot bara de policyer som har angetts, med en app och dess forkar på en rad.
2. Kör `preview` för att se vad nästa rensning skulle ta bort och hur mycket utrymme som frigörs. Ingenting tas bort.
3. Kör `set` med minst en regel. `set` ersätter alla regler, så skicka med hela policyn varje gång. `set` utan regler nekas.
4. Kör `clear` för att gå tillbaka till standardvärdet. Då gäller standardvärdet, och det tar också bort äldre säkerhetskopior. Med ett fönster för fördröjd radering kan ändringen börja gälla senare.

| Regel | Sparar |
|------|-------|
| `--keep-last <n>` | De senaste ögonblicksbilderna |
| `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly <n>` | Den nyaste ögonblicksbilden i vart och ett av så många perioder |
| `--keep-within <duration>` | Alla ögonblicksbilder inom det tidsspannet från strömmens nyaste, till exempel `24h` |
| `--stream <id>` | Tillämpar policyn på en ström |

En strategi kan innehålla policyn för sina repositoryn: `rdc backup strategy set daily --retention last=7,daily=7,weekly=4,monthly=6`, och `--retention none` tar bort den. Policyn går till de appar som strategin själv omfattar. En strategi som bara omfattar en fork anger ingen policy, eftersom en fork delar historik med sin app. Av samma skäl tar en policy på en app också bort gamla säkerhetskopior av dess forkar.

När två strategier med olika policyer omfattar samma app skickas ingen av policyerna, och `rdc backup schedule` namnger båda strategierna. Ge dem samma `--retention`, undanta appen från den ena, eller ange en policy för själva appen med `retention set`. En policy som redan gäller ligger kvar till dess, och `rdc backup retention clear my-app` går tillbaka till standardvärdet.

De nyaste ögonblicksbilderna som har klarat en kontroll skyddas också, se [Verifiera och reparera](/sv/docs/backup-restore-verify).

En enskild ögonblicksbild tar du bort med `rdc backup snapshots delete my-app <snapshot-id>`. Data som bara den använde raderas 7 dagar efter [fördröjningen för borttagningar](#delayed-destruction). En ögonblicksbild av en fork nekas under appens namn, så ange forken, som `my-app:test`. När en ögonblicksbilds repository inte längre finns i konfigurationen tar en människa bort den vid en terminal och skriver in dess id.

## När ett repository har raderats

| Raderat | Dess säkerhetskopior i molnet |
|---------|-------------------|
| En app, borttagen av en människa som godkänner det med en passkey | De ligger kvar som de är till 7 dagar efter att maskinen har släppt disken, eller till dess att [fördröjningen för borttagningar](#delayed-destruction) löper ut om det är senare. Därefter sparas de 3 nyaste i varje ström i 90 dagar och går sedan ut |
| En app, borttagen av ett skript eller en AI, eller utan det godkännandet | De ligger kvar och räknas mot planens kvot tills en människa tar bort dem |
| En app, med `rdc repo delete my-app --now --purge-backups` | Alla tas bort när fördröjningen löper ut, även forkarnas. Bara en människa kan göra detta. I ett skript tas appen bort, dess säkerhetskopior ligger kvar och kommandot slutar med ett fel som anger kommandot för att ta bort dem |
| En fork | De ligger kvar och räknas mot planens kvot tills en människa tar bort dem eller appens policy för lagringstid gallrar bort dem |

Maskinen sparar en apps disk i minst 7 dagar, eller inte alls med `--now`.

Ögonblicksbilderna av en raderad fork lagras tillsammans med appens. En människa tar bort dem en i taget, enligt beskrivningen ovan. `rdc backup purge my-app` tar bort alla tillsammans, med alla säkerhetskopior av appen, när fördröjningen för borttagningar löper ut.

### Appen är redan borttagen

Efter en borttagning med `--now` fungerar `rdc backup purge my-app` fortfarande. Efter alla andra borttagningar finns appens namn inte längre i konfigurationen, så dess säkerhetskopior tar du bort med appens id:

```bash
rdc backup purge --lineage <id>
```

1. Ta kommandot med id:t från utdatan vid borttagningen, eller kör `rdc backup purge my-app`, som anger det. `rdc backup usage` listar också id:n.
2. Skriv in id:t en gång till när kommandot frågar.
3. Vill du ångra innan fördröjningen löper ut, kör samma kommando med `--cancel`.

När forkar av appen fortfarande finns i konfigurationen tas även deras säkerhetskopior bort, och bara en människa vid en terminal kan göra det. Utan sina säkerhetskopior kan en app ändå hämtas tillbaka med `rdc repo undelete` så länge maskinen sparar disken.

## Fördröjd radering

```bash
rdc backup immutability show
rdc backup immutability set 7
rdc backup undelete <snapshot-id>
```

Med ett fönster på `D` dagar (0 till 30, 7 som standard) väntar borttagning av en ögonblicksbild, rensning av ett repository (`rdc backup purge`) och en ändring av lagringstiden som sparar mindre alla i `D` dagar. Fram till dess kan de ångras med `undelete` eller `purge --cancel`. En borttagen ögonblicksbild går fortfarande att återställa medan den väntar, och ägaren och administratörerna aviseras direkt. En ändring som sparar mer gäller omedelbart. En rensning raderar innehållet när fönstret löper ut. Efter borttagning av en ögonblicksbild eller en ändring som sparar mindre raderas innehållet `D + 7` dagar efter begäran.

Begränsningar: det är kontoservern som upprätthåller fönstret, inte objektlagret, så det här är inte WORM-lagring. Det skyddar inte mot en ägare eller administratör som väntar ut tiden, eller mot att själva lagringen går förlorad när det bara finns ett mål.

## Aktiv och väntande lagring

`rdc backup usage` redovisar två värden. Aktiv lagring är det som sparade ögonblicksbilder kan återställa, och bara den räknas mot planens kvot. Väntande lagring är lagring som ingen sparad ögonblicksbild längre pekar på. Den behålls i 7 dagar innan den tas bort och debiteras inte.

Väntande lagring har ett tak på två gånger planens kvot. Över taket nekas en ström som har sparat något för mindre än 60 minuter sedan en ny uppladdning tills lagringen har minskat, och körningen missar sitt [skyddsmål](/sv/docs/backup-restore-critical). En ström som körs en gång i timmen eller mer sällan nekas aldrig. `rdc backup reconcile --check` jämför liggaren över lagrade byte med lagret och avslutas med 1 om de skiljer sig.

## Relaterat

- [Säkerhetskopiering och återställning](/sv/docs/backup-restore)
- [Rensning](/sv/docs/pruning)
- [Mål för säkerhetskopior](/sv/docs/backup-destinations)
