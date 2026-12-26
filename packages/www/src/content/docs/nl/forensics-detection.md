---
title: "Forensisch onderzoek: detectie"
description: "Hoe forensisch onderzoek ongewoon verkeer signaleert, een repository op volledige registratie zet en eigenaren en beheerders waarschuwt."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 9.1
language: nl
sourceHash: "1863590d94209bbb"
---

# Forensisch onderzoek: detectie

Registratie alleen laat pas zien wat er is gebeurd wanneer iemand gaat kijken. Detectie bekijkt de records zodra ze binnenkomen, zodat een repository die gegevens naar buiten begint te sturen wordt gesignaleerd terwijl het gebeurt. Elke repository wordt met haar eigen geschiedenis vergeleken, nooit met een vaste drempel voor alle. Voor de accounts die Rediacc host, is detectie gepland en nog niet beschikbaar.

## De piektrigger

Op elk registratieniveau houdt een trigger het aantal uitgaande bytes per minuut in de gaten. Als één minuut boven tien keer het eigen voortschrijdende gemiddelde van de repository uitkomt, en boven 50 MiB, schakelt de repository 24 uur lang over op registratie op niveau `full`. De trigger heeft eerst 24 uur waarneming nodig. Een minuut die de trigger activeert, telt niet mee in het gemiddelde, zodat één exfiltratie niet de basislijn kan verhogen die de volgende moet opvangen.

De trigger draait op de machine en reageert dus direct, ook offline.

## Detectoren aan de serverkant

De accountserver voert eigen detectoren uit op de binnenkomende records, zodat de detectie ook werkt als een machine is gecompromitteerd. Geen enkel taalmodel leest afzonderlijke records.

| Detector | Zoekt naar |
|---|---|
| Basislijnen per uur van de week | Bytes, verbindingen, bestemmingen, DNS-namen en processen buiten het gebruikelijke ritme van de repository voor dat uur |
| Nieuwheid van stromen | Een stroom die niet lijkt op de eerder geziene stromen |
| Uitschieters in batches | Een batch stromen die als uitschieter scoort, met de kenmerken die de score bepaalden |
| Voor het eerst gezien | Een proces dat een gevoelig bestand opent dat het nog niet eerder heeft geopend |

Elke bevinding noemt de redenen die haar hebben opgeleverd, en de uitleg is uit die redenen opgebouwd.

## Waarschuwingen

Een bevinding wordt een melding in het portaal en een e-mail aan de eigenaren, de beheerders en het beveiligingscontact. Een bevinding op een offline machine zet de repository op die machine op `full` en wordt afgeleverd zodra de verbinding terug is, met het oorspronkelijke tijdstip van de detectie.

## Updates van de detectoren

De parameters van de detectoren worden als ondertekende bundels geleverd, en een niet-ondertekende of oudere bundel wordt geweigerd. Air-gapped installaties krijgen dezelfde ondertekende bundel met `rdc server bundle`, tenzij `--no-models` wordt meegegeven.

## Volgende stappen

1. Open een onderzoek voor de repository om de gesignaleerde stromen in de tijdlijn te zien.
2. Meld een incident om het bewijs te bevriezen ([Incidentrespons](/nl/docs/incident-response)).

## Gerelateerd

- [Forensisch onderzoek](/nl/docs/forensics)
- [Incidentrespons](/nl/docs/incident-response)
