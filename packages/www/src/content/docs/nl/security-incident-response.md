---
title: "Reactie op beveiligingsincidenten"
description: "Hoe Rediacc eigen beveiligingsincidenten afhandelt: de gefaseerde berichten aan klanten, de velden van art. 33, lid 3, AVG, de meldroute van de CRA en wat klanten ontvangen."
category: "Legal"
tags:
  - security
  - compliance
subcategory: foundations
order: 10
language: nl
sourceHash: "5872c4e2491707fc"
---

Deze pagina beschrijft wat er gebeurt als Rediacc zelf een beveiligingsincident heeft, zoals een inbraak in zijn eigen systemen of een actief misbruikte kwetsbaarheid in zijn producten. Incidenten in de eigen repository's van een klant moet de klant zelf onderzoeken en melden, en Rediacc levert de hulpmiddelen voor het bewijs ([Incidentrespons](/nl/docs/incident-response)). Kwetsbaarheidsmeldingen van buitenaf volgen het [meldingsbeleid](/nl/docs/security-disclosure-policy).

## Fasen

Voor elk incident loopt een klok vanaf het moment dat Rediacc ervan op de hoogte is. Informatie wordt in fasen verstrekt, omdat het volledige beeld zelden op de eerste dag bekend is en art. 33, lid 4, AVG informatie in stappen toestaat.

| Fase | Termijn | Inhoud |
|---|---|---|
| Vroegtijdige waarschuwing | Binnen 24 uur | Wat tot nu toe bekend is, en of kwaadwillige handelingen worden vermoed |
| Melding | Binnen 72 uur | De aard van het incident, een eerste beoordeling en de genomen maatregelen |
| Eindverslag | Binnen één maand na de melding; 14 dagen nadat een corrigerende of beperkende maatregel beschikbaar is bij een actief misbruikte kwetsbaarheid | Een gedetailleerde beschrijving, de hoofdoorzaak en de toegepaste en lopende maatregelen |

## Velden van art. 33, lid 3

Elke fase bevat de vier onderdelen van art. 33, lid 3, AVG:

1. De aard van de inbreuk, met de categorieën en het geschatte aantal betrokkenen en records.
2. De naam en contactgegevens van het contactpunt.
3. De waarschijnlijke gevolgen.
4. De genomen of voorgestelde maatregelen, waaronder maatregelen om de nadelige gevolgen te beperken.

Een waarde die nog niet bekend is, wordt als zodanig gemarkeerd, met de datum waarop ze bekend zal zijn.

## Wat klanten ontvangen

Als een incident een organisatie raakt:

- Elke fase komt binnen als melding in het portaal en als e-mail aan de eigenaren, de beheerders en het beveiligingscontact. Meldingsvoorkeuren gelden niet, omdat dit beveiligingsberichten zijn.
- Een banner in het portaal verwijst naar de incidentpagina, die elke gepubliceerde fase toont.
- Bij elke fase hoort een STIX 2.1-bundel met de indicatoren van compromittering voor beveiligingstools.

Een organisatie die niet is geraakt, ontvangt niets. Eigenaren en beheerders stellen het beveiligingscontact in het portaal in.

## Meldingen aan toezichthouders

- **AVG.** Als Rediacc verwerker is, informeert het gefaseerde bericht de verwerkingsverantwoordelijke zonder onredelijke vertraging (art. 33, lid 2), en de verwerkingsverantwoordelijke beslist over de melding aan zijn toezichthouder. Als Rediacc verwerkingsverantwoordelijke is, meldt het de inbreuk zo mogelijk binnen 72 uur aan de bevoegde toezichthoudende autoriteit (art. 33, lid 1).
- **Cyber Resilience Act.** Vanaf 11 september 2026 verplicht art. 14 van Verordening (EU) 2024/2847 een fabrikant om een actief misbruikte kwetsbaarheid of een ernstig incident via het centrale meldplatform te melden aan het aangewezen CSIRT en aan ENISA, in dezelfde stappen van 24 uur, 72 uur en eindverslag. Eén incidentdossier voedt zowel het bericht aan de klant als de melding.

## Een vermoedelijk incident melden

Wie een incident vermoedt dat Rediacc raakt, ook een klant die onverwacht gedrag in een onderdeel van Rediacc ziet, schrijft naar [security@rediacc.com](mailto:security@rediacc.com).

## Gerelateerd

- [Beleid voor het melden van kwetsbaarheden](/nl/docs/security-disclosure-policy)
- [Incidentrespons](/nl/docs/incident-response)
- [Incidentrapporten](/nl/docs/incident-reports)
