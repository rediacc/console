---
title: "Hantering av säkerhetsincidenter"
description: "Hur Rediacc hanterar egna säkerhetsincidenter: de stegvisa meddelandena till kunder, uppgifterna enligt GDPR art. 33.3, rapporteringsvägen enligt CRA och vad kunderna får."
category: "Legal"
tags:
  - security
  - compliance
subcategory: foundations
order: 10
language: sv
sourceHash: "5872c4e2491707fc"
---

Den här sidan beskriver vad som händer när Rediacc självt drabbas av en säkerhetsincident, till exempel ett intrång i de egna systemen eller en sårbarhet i produkterna som utnyttjas aktivt. Incidenter i en kunds egna repositoryn utreder och anmäler kunden själv, och Rediacc tillhandahåller verktygen för bevis ([Incidenthantering](/sv/docs/incident-response)). Rapporter om sårbarheter utifrån följer [policyn för rapportering](/sv/docs/security-disclosure-policy).

## Etapper

För varje incident börjar en klocka gå när Rediacc får kännedom om den. Informationen lämnas i etapper, eftersom hela bilden sällan är känd första dagen och GDPR art. 33.4 tillåter information i omgångar.

| Etapp | Senast | Innehåll |
|---|---|---|
| Tidig varning | Inom 24 timmar | Vad som är känt hittills, och om avsiktligt skadliga handlingar misstänks |
| Anmälan | Inom 72 timmar | Incidentens art, en första bedömning och de åtgärder som vidtagits |
| Slutrapport | Inom en månad efter anmälan; 14 dagar efter att en korrigerande eller begränsande åtgärd finns tillgänglig för en aktivt utnyttjad sårbarhet | En detaljerad beskrivning, grundorsaken samt vidtagna och pågående åtgärder |

## Uppgifter enligt art. 33.3

Varje etapp innehåller de fyra uppgifterna i GDPR art. 33.3:

1. Personuppgiftsincidentens art, med kategorier och ungefärligt antal registrerade och poster.
2. Namn och kontaktuppgifter för kontaktpunkten.
3. De sannolika konsekvenserna.
4. Vidtagna eller föreslagna åtgärder, även åtgärder för att mildra negativa effekter.

Ett värde som ännu inte är känt markeras som sådant, med det datum då det kommer att vara känt.

## Vad kunderna får

När en incident påverkar en organisation:

- Varje etapp kommer som ett meddelande i portalen och ett mejl till ägare, administratörer och säkerhetskontakten. Inställningar för aviseringar gäller inte, eftersom det här är säkerhetsmeddelanden.
- En banner i portalen länkar till sidan om incidenten, som visar alla publicerade etapper.
- Varje etapp erbjuder ett STIX 2.1-paket med indikatorer på intrång för säkerhetsverktyg.

En organisation som inte påverkas får ingenting. Ägare och administratörer anger säkerhetskontakten i portalen.

## Rapportering till myndigheter

- **GDPR.** När Rediacc är personuppgiftsbiträde informerar det stegvisa meddelandet den personuppgiftsansvarige utan onödigt dröjsmål (art. 33.2), och den ansvarige avgör om myndigheten ska underrättas. När Rediacc är personuppgiftsansvarig anmäler Rediacc till den behöriga tillsynsmyndigheten inom 72 timmar där det är möjligt (art. 33.1).
- **Cyberresiliensförordningen.** Från och med den 11 september 2026 kräver art. 14 i förordning (EU) 2024/2847 att en tillverkare rapporterar en aktivt utnyttjad sårbarhet eller en allvarlig incident till den utsedda CSIRT-enheten och ENISA via den gemensamma rapporteringsplattformen, i samma steg: 24 timmar, 72 timmar och slutrapport. En och samma incidentpost ligger till grund för både meddelandet till kunder och anmälan.

## Rapportera en misstänkt incident

Den som misstänker en incident som berör Rediacc, även en kund som ser oväntat beteende i en komponent från Rediacc, skriver till [security@rediacc.com](mailto:security@rediacc.com).

## Relaterat

- [Policy för rapportering av sårbarheter](/sv/docs/security-disclosure-policy)
- [Incidenthantering](/sv/docs/incident-response)
- [Incidentrapporter](/sv/docs/incident-reports)
