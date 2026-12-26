---
title: "Forensik: upptäckt"
description: "Hur forensiken flaggar onormal trafik, växlar ett repository till fullständig insamling och larmar ägare och administratörer."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 9.1
language: sv
sourceHash: "1863590d94209bbb"
---

# Forensik: upptäckt

Med enbart insamling syns det som har hänt först när någon tittar. Upptäckten granskar posterna när de kommer in, så ett repository som börjar föra ut data flaggas medan det pågår. Varje repository jämförs med sin egen historik, aldrig med ett fast tröskelvärde för alla. På konton som Rediacc driver är upptäckten planerad och ännu inte tillgänglig.

## Utlösaren för toppar

På alla insamlingsnivåer bevakar en utlösare antalet utgående byte per minut. När en minut stiger över tio gånger repositoryts eget glidande medelvärde, och över 50 MiB, växlar repositoryt till insamlingsnivån `full` i 24 timmar. Utlösaren behöver först 24 timmars observation. En minut som utlöser räknas inte in i medelvärdet, så ett utflöde av data kan inte höja den baslinje som ska fånga nästa.

Utlösaren körs på maskinen, så den reagerar direkt, även utan uppkoppling.

## Detektorer på serversidan

Kontoservern kör egna detektorer på inkommande poster, så upptäckten fungerar även om en maskin har komprometterats. Ingen språkmodell läser enskilda poster.

| Detektor | Letar efter |
|---|---|
| Baslinjer per timme i veckan | Byte, anslutningar, mål, DNS-namn och processer utanför repositoryts vanliga rytm för den timmen |
| Nya flöden | Ett flöde som inte liknar tidigare flöden |
| Avvikande batcher | En batch av flöden som bedöms som avvikande, med de egenskaper som avgjorde bedömningen |
| Första gången | En process som öppnar en känslig fil den inte har öppnat tidigare |

Varje fynd listar skälen till det, och förklaringen byggs av dessa skäl.

## Larm

Ett fynd blir en avisering i portalen och ett mejl till ägare, administratörer och säkerhetskontakten. Ett fynd på en maskin utan uppkoppling växlar maskinens repository till `full` och levereras när anslutningen är tillbaka, med den ursprungliga tidpunkten för upptäckten.

## Uppdateringar av detektorerna

Parametrarna för detektorerna levereras som signerade paket, och ett osignerat eller äldre paket avvisas. Isolerade installationer får samma signerade paket med `rdc server bundle`, om inte `--no-models` anges.

## Nästa steg

1. Öppna en utredning på repositoryt för att se de flaggade flödena i tidslinjen.
2. Deklarera en incident för att frysa bevisen ([Incidenthantering](/sv/docs/incident-response)).

## Relaterat

- [Forensik](/sv/docs/forensics)
- [Incidenthantering](/sv/docs/incident-response)
