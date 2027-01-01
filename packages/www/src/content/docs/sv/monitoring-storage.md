---
title: "Övervakning: lagringens hälsa och scrub"
description: Läs rapporten om lagringens hälsa för kvot, delat utrymme och utrymme som kan frigöras, och kontrollera den veckovisa integritetskontrollen av datalagret.
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.2
language: sv
sourceHash: "11b9b44331887555"
---

# Övervakning: lagringens hälsa och scrub

Ett repository tar bara upp diskutrymme för de data det innehåller, och forkar delar oförändrade data med originalet. Rapporten om lagringens hälsa visar vad varje repository faktiskt kostar poolen, och den veckovisa integritetskontrollen (scrub) upptäcker tyst datakorruption.

## Rapport om lagringens hälsa

```bash
rdc machine status server-1 --storage-health
```

| Kolumn | Betydelse |
|---|---|
| Quota | Den största storlek repositoryt kan växa till |
| Allocated | Vad repositoryt upptar i poolen just nu |
| Unique | Data som bara det här repositoryt äger |
| Shared | Data som delas med forkar och andra besläktade repositoryn |
| Reclaimable | Tilldelat utrymme som inte längre används. [`rdc repo trim`](/sv/docs/repositories-storage#reclaim-space-with-trim) lämnar tillbaka det. `-` när det är avmonterat |
| Discards | Om utrymme som frigörs inne i repositoryt går tillbaka till poolen |
| Divergence | Andelen av repositoryt som bara det har |
| Frag | Värde för fragmentering, endast information |

Kvot och tilldelning skiljer sig åt med avsikt. Ett repository med en kvot på 20 GB som lagrar 6 GB kostar poolen ungefär 6 GB, så den sammanlagda kvoten kan vara större än poolen.

Under tabellen visar en sammanfattning av poolen fyllnadsgraden och hur mycket utrymme som ögonblicksbilder för säkerhetskopiering håller fast. Medan en säkerhetskopiering körs fortsätter dess ögonblicksbild att hänvisa till delade data, så borttagningar och trim frigör mindre utrymme tills cykeln är slut. Gamla ögonblicksbilder från avbrutna säkerhetskopieringar tas bort automatiskt, eller med `rdc machine prune`. En andra sammanfattning anger virtuell storlek, unika data, delade data och effektivitet. En effektivitet nära 100 % är normal för många forkar av samma källa.

Genomsökningen tar 5 till 15 sekunder.

### Om fragmentering

Kolumnen Frag visar höga värden vid databas- och containerlaster och säger ingenting om läshastigheten på SSD. Det finns med avsikt inget kommando för defragmentering: en defragmentering skulle göra att forkar och ögonblicksbilder slutar dela data och kan blåsa upp användningen av poolen.

## Veckovis scrub

Varje maskin kör en integritetskontroll av sitt datalager varje vecka, på söndagen kl. 02.00 i maskinens tid, med en slumpmässig fördröjning på upp till en timme, med I/O-prioriteten idle. Räkna med ungefär 8 minuter per 100 GB på SSD. Schemat ställs in automatiskt när Rediacc-agenten installeras eller uppdateras.

Det senaste resultatet visas som `scrub_status` i `rdc machine status server-1 --system --output json`.

| Status | Betydelse |
|---|---|
| `ok` | Den senaste kontrollen hittade inga fel |
| `never_run` | Kontrollen är schemalagd men har inte körts ännu |
| `overdue` | Den senaste kontrollen är mer än 14 dagar gammal |
| `errors_found` | Kontrollsummor som inte stämmer, se `total_errors` och `uncorrectable` |
| `failed` | Kontrollen avslutades med ett fel |

Block som inte går att rätta kan inte repareras, eftersom ett datalager på en enda disk inte har någon andra kopia. Återställ det berörda repositoryt från den senaste säkerhetskopian ([Säkerhetskopiering och återställning](/sv/docs/backup-restore)).

### Kör en kontroll nu

Efter ett strömavbrott eller en diskflytt:

```bash
rdc term connect server-1 -c "sudo systemctl start rediacc-scrub.service"
```

Kommandot avslutas när scrub-körningen är klar och skriver inte ut något resultat. Läs resultatet i `scrub_status`.

## Relaterat

- [Övervakning](/sv/docs/monitoring)
- [Repositoryn](/sv/docs/repositories)
- [Gränser](/sv/docs/limits)
