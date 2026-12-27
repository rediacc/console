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
sourceHash: "c50ad125a89c5353"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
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

En enskild ögonblicksbild tar du bort med `rdc backup snapshots delete my-app <snapshot-id>`, och data som bara den använde frigörs vid nästa skräpinsamling. En ögonblicksbild av en fork nekas under appens namn, så ange forken, som `my-app:test`. När en ögonblicksbilds repository inte längre finns i konfigurationen tar en människa bort den vid en terminal och skriver in dess id. Detsamma gäller `rdc backup purge --lineage <id>` när bara forkar av appen finns kvar.

## När ett repository har raderats

| Raderat | Dess säkerhetskopior i molnet |
|---------|-------------------|
| En app | Så länge appens maskin sparar disken, minst 7 dagar, ligger de kvar som de är. Efter den tiden och [fördröjningen för borttagningar](#delayed-destruction) sparas de nyaste ögonblicksbilderna i 90 dagar och går sedan ut. Med `rdc repo delete my-app --now --purge-backups` tas alla bort när fördröjningen löper ut |
| En fork | De ligger kvar och räknas mot planens kvot tills de tas bort |

Ögonblicksbilderna av en raderad fork lagras tillsammans med appens. En människa tar bort dem en i taget, enligt beskrivningen ovan. `rdc backup purge my-app` tar bort alla tillsammans, med alla säkerhetskopior av appen, när fördröjningen för borttagningar löper ut.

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
