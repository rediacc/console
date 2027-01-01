---
title: Herstel naar een eerder moment
description: "Herstel weken geleden verwijderde gegevens uit snapshots van de repository, ook als gewone back-ups er al niet meer bij kunnen."
category: Use Cases
tags:
  - backup
  - storage
subcategory: resilience
order: 2
language: nl
sourceHash: "e627d20115d988d3"
---

> **Wanneer anderen gegevens voorgoed verliezen, kunt u terug in de tijd.**

**Let op:** Dit is een **voorbeeld van een toepassing** dat laat zien hoe Rediacc dit soort problemen aanpakt. Rediacc is een startup. Dit zijn realistische scenario's waarvoor het product is gebouwd, geen afgeronde praktijkvoorbeelden.

**Crisisscenario:** Een nieuwe medewerker heeft 3 weken geleden **per ongeluk** belangrijke rijen uit uw live database **verwijderd**. Uw back-upsysteem bewaart maar 2 weken aan geschiedenis. In een gewone opstelling zijn die gegevens weg.

## Het probleem

Mehmet beheert de database van een groot e-commerceplatform. Op een ochtend beginnen klanten te klagen dat oude bestelgegevens **niet meer zichtbaar** zijn. Hij gaat het na. Een pas aangenomen engineer had 3 weken geleden **per ongeluk** belangrijke rijen uit de live database **verwijderd**, **doordat hij verbinding maakte met de live database in plaats van met de testomgeving**. De klassieke fout. Elke DBA heeft die fout zelf gemaakt of een nieuwe collega die zien maken.

**Bestaand back-upsysteem:**
* Eenmaal per week worden volledige back-ups gemaakt
* Dagelijks worden **incrementele back-ups** vastgelegd

**Het dilemma:** het verwijderen gebeurde **vóór de oudste back-up die nog wordt bewaard**, dus de verloren gegevens staan in geen enkel back-upbestand. De dagelijkse back-ups bevatten **alleen de wijzigingen van de laatste 2 weken**, dus **de verwijderde rijen kunnen niet worden hersteld**.

## Gevolgen van de crisis

Door de verloren gegevens:
* Kan het bedrijf **de terugbetalingsverzoeken** van zijn klanten **niet verwerken**
* Ontstaan er inconsistenties in het betaalsysteem
* Verspreiden de klachten zich snel op sociale media

**Resultaten:**
* Het klantenserviceteam staat onder **zware druk**
* De reputatie van de organisatie wordt **snel beschadigd**
* Handmatig gegevensherstel brengt **maar een deel van de gegevens** terug

**Extra uitdaging:**
* Om opslagkosten te beperken, bewaart de organisatie **alleen de back-ups van de laatste 2 weken**
* De verwijderde gegevens zitten niet in de **recente back-ups**

## De oplossing met Rediacc

Dit is de tijdmachine die Mehmet met Rediacc opzet:

![Herstel naar een eerder moment](/img/time-travel-recovery.svg)

### 1. **Snapshots**
* Een back-upstrategie maakt elk uur een snapshot van de repository, en een bewaarbeleid bewaart de snapshots langer dan 3 weken
* Deze snapshots dekken ook de momenten vlak voordat de gegevens werden verwijderd

### 2. **Terug in de tijd**
* Mehmet kiest met `rdc backup restore --at` een tijdstip vlak vóór het verwijderen
* De snapshot van 3 weken geleden wordt onder een nieuwe naam hersteld, naast de live database. Hoe lang dat duurt, hangt af van de grootte

### 3. **Volledig herstel**
* De herstelde kopie bevat de verwijderde rijen nog. Mehmet kopieert ze terug naar de live database
* Een herstel brengt de in Rediacc opgeslagen geheimen niet terug. Mehmet stelt de geheimen die de kopie nodig heeft opnieuw in met `rdc repo secret set`

## Resultaat

* De verwijderde rijen staan **weer in de live database**
* De live database **bleef draaien** tijdens het herstel
* Elke uursnapshot sloeg **alleen de gewijzigde gegevens** op
