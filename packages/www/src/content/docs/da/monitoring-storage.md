---
title: "Overvågning: lagerpladsens tilstand og scrub"
description: "Læs rapporten over lagerpladsens tilstand for kvote, delt plads og plads, der kan frigøres, og kontrollér datastorens ugentlige integritetsscrub."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.2
language: da
sourceHash: "11b9b44331887555"
---

# Overvågning: lagerpladsens tilstand og scrub

Et repository optager kun diskplads til de data, det indeholder, og forks deler uændrede data med det overordnede repository. Rapporten over lagerpladsens tilstand viser, hvad hvert repository reelt koster puljen, og det ugentlige scrub opdager skjult datakorruption.

## Rapport over lagerpladsens tilstand

```bash
rdc machine status server-1 --storage-health
```

| Kolonne | Betydning |
|---|---|
| Quota | Den største størrelse, repositoryet kan vokse til |
| Allocated | Det, repositoryet optager i puljen nu |
| Unique | Data, som kun dette repository ejer |
| Shared | Data, der deles med forks og andre beslægtede repositories |
| Reclaimable | Tildelt plads, der ikke længere bruges; [`rdc repo trim`](/da/docs/repositories-storage#reclaim-space-with-trim) giver den tilbage. `-`, når det ikke er monteret |
| Discards | Om plads, der frigøres inde i repositoryet, returneres til puljen |
| Divergence | Den andel af repositoryet, der er unik for det |
| Frag | Fragmenteringsscore; kun til orientering |

Kvote og tildeling er bevidst forskellige. Et repository med en kvote på 20 GB, der gemmer 6 GB, koster puljen cirka 6 GB, så den samlede kvote kan overstige puljens størrelse.

Under tabellen viser en oversigt over puljen fyldningsgraden og hvor meget plads, der er bundet af sikkerhedskopiernes snapshots. Mens en sikkerhedskopiering kører, henviser dens snapshot fortsat til delte data, så sletninger og trim frigør mindre plads, indtil forløbet er slut. Forældede snapshots fra afbrudte sikkerhedskopieringer fjernes automatisk eller med `rdc machine prune`. En anden oversigt viser virtuel størrelse, unikke data, delte data og effektivitet. En effektivitet tæt på 100 % er normal for mange forks af samme repository.

Scanningen tager 5 til 15 sekunder.

### Om fragmentering

Kolonnen Frag viser høje værdier ved database- og containerworkloads og forudsiger ikke læsehastigheden på SSD'er. Der er bevidst ingen kommando til defragmentering: en defragmentering ville stoppe forks og snapshots i at dele data og kan øge forbruget i puljen.

## Ugentligt scrub

Hver maskine kører et integritetsscrub af sin datastore hver uge, søndag kl. 02.00 (maskinens tid) med en tilfældig forsinkelse på op til en time og med laveste I/O-prioritet. Regn med cirka 8 minutter pr. 100 GB på SSD. Tidsplanen oprettes automatisk, når Rediacc-agenten installeres eller opdateres.

Det seneste resultat vises som `scrub_status` i `rdc machine status server-1 --system --output json`.

| Status | Betydning |
|---|---|
| `ok` | Det seneste scrub fandt ingen fejl |
| `never_run` | Scrubbet er planlagt, men har ikke kørt endnu |
| `overdue` | Det seneste scrub er over 14 dage gammelt |
| `errors_found` | Kontrolsummer stemmer ikke; se `total_errors` og `uncorrectable` |
| `failed` | Scrubbet afsluttede med en fejl |

Blokke under `uncorrectable` kan ikke repareres, fordi en datastore på én disk ikke har en ekstra kopi. Gendan det berørte repository fra den nyeste sikkerhedskopi ([Sikkerhedskopiering og gendannelse](/da/docs/backup-restore)).

### Kør et scrub nu

Efter et strømsvigt eller en diskmigrering:

```bash
rdc term connect server-1 -c "sudo systemctl start rediacc-scrub.service"
```

Kommandoen afsluttes, når scrubbet er færdigt, og udskriver intet resultat. Læs resultatet i `scrub_status`.

## Relateret

- [Overvågning](/da/docs/monitoring)
- [Repositories](/da/docs/repositories)
- [Grænser og kvoter](/da/docs/limits)
