---
title: "Delegatiecertificaten"
description: "Geldigheidsregels, de limiet van één actief certificaat en de werkwijze in het portaal voor delegatiecertificaten bij on-premise-installaties."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.1
language: nl
sourceHash: "a3d1a527c6db0f6e"
---

# Delegatiecertificaten

Een delegatiecertificaat geeft een on-premise-installatie het recht om licenties met een eigen sleutel te ondertekenen, binnen de grenzen van het abonnement. Organisaties waarvan de machines de accountserver van Rediacc bereiken, hebben er geen nodig. De portaalpagina op **/account/delegation-certs** is voor elke klant zichtbaar, en alleen de geldigheidslimieten verschillen per abonnement.

## Wat een certificaat bevat

Het certificaat noemt het abonnement en neemt de limieten ervan op: machines, grootte van repository's en uitgiften per maand. Het legt ook een maximum op het totale aantal uitgiften vast, de openbare sleutel van de on-premise-server, het beginpunt van de keten en de geldigheidsperiode. Rediacc ondertekent het, dus het kan niet worden bewerkt.

## Geldigheid
<!-- proof: renewal-threshold -->

| Abonnement | Standaardgeldigheid | Maximum |
|---|---|---|
| Free | 15 dagen | 30 dagen |
| Professional | 60 dagen | 120 dagen |
| Business | 90 dagen | 180 dagen |
| Enterprise | 120 dagen | 365 dagen |

De standaard geldt wanneer geen duur wordt aangevraagd, en het maximum is de langste duur die kan worden aangevraagd. De ondersteuning kan op een abonnement een aangepaste waarde instellen, die zowel de standaard als het maximum vervangt, binnen 1 tot 365 dagen. Elk certificaat is bovendien begrensd tot de einddatum van het abonnement plus 3 dagen respijt, zodat maandabonnementen certificaten krijgen die aansluiten op de factureringscyclus.

Het dialoogvenster voor het aanmaken toont vooraf de werkelijke duur en waarom die is ingekort: het maximum van het abonnement, een afwijkende instelling van het abonnement of het einde van het abonnement.

Installaties met automatische verlenging verlengen het certificaat wanneer ongeveer een derde van de geldigheid over is, maar nooit eerder dan het ingestelde aantal dagen vóór de vervaldatum (standaard 14).

## Eén actief certificaat

Een abonnement heeft hoogstens één actief certificaat. Elke installatie dwingt haar quota af tegen haar eigen lokale register, dus meerdere certificaten zouden het quotum vermenigvuldigen zonder dat dit te verrekenen is. Omgevingen zoals productie, staging en disaster recovery hebben elk een eigen abonnement nodig.

Bij het aanmaken van een tweede certificaat verschijnt een dialoogvenster met twee keuzes:

- **Verlengen (aanbevolen).** Verlengt de bestaande keten. Al uitgegeven licenties blijven werken.
- **Intrekken en nieuw aanmaken.** Start een nieuwe keten. Licenties die onder het oude certificaat zijn uitgegeven, worden niet meer geverifieerd zodra de geldigheid ervan eindigt. Gebruik dit alleen na de overstap naar een nieuwe installatie met een andere sleutel, of na een gecompromitteerde sleutel.

Aanmaken is beperkt tot 10 pogingen per voortschrijdende 24 uur per abonnement, mislukte pogingen inbegrepen. Het portaal toont wanneer u het opnieuw kunt proberen.

## Wie mag wat

| Actie | Eigenaar | Beheerder | Lid |
|---|---|---|---|
| Lijst bekijken, inzien, downloaden | Ja | Ja | Ja |
| Aanmaken, intrekken, token voor automatische verlenging aanmaken, een air-gapped verlenging verwerken | Ja | Ja | Nee |

## Automatische verlenging inschakelen

`rdc server install` schakelt dit in wanneer het ingelogde account het certificaat uitgeeft. De opdracht maakt een token aan en schrijft de waarden `UPSTREAM_URL` en `UPSTREAM_API_KEY` in de instellingen van de server. Het portaal heeft geen knop voor dit token.

Het token verloopt nooit en geeft geen toegang tot het account: het kan het certificaat verlengen en, als de doorgifte van pushberichten is ingeschakeld, die berichten verzenden. De omgevingsinstellingen staan in [On-premise-installatie](/nl/docs/on-premise).

## Gerelateerd

- [Licentieketen en delegatie](/nl/docs/license-chain)
- [Verlengen en auditen zonder netwerkverbinding](/nl/docs/license-chain-air-gapped)
- [On-premise-installatie](/nl/docs/on-premise)
