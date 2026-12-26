---
title: Verouderde databases schalen
description: "Schaal verouderde databases zonder migratie door de gegevens regelmatig naar andere servers te kopiëren en leesquery's te verdelen."
category: Use Cases
tags:
  - migration
  - forking
subcategory: scaling
order: 3
language: nl
sourceHash: "2655892f756dd63a"
---

> **Uw verouderde database houdt u tegen. Kom ervan los zonder iets stuk te maken.**

**Let op:** Dit is een **voorbeeld van een toepassing** dat laat zien hoe Rediacc dit probleem kan oplossen. Rediacc is een startup, en deze scenario's zijn mogelijke toepassingen, geen afgeronde praktijkvoorbeelden.

**Crisisscenario:** Hoewel het aantal servers met Kubernetes met een factor 10 werd vergroot, verbeterden de prestaties maar met een factor 2. Klanten klaagden over trage query's, de kosten stegen zonder bevredigend resultaat en de reputatie liep gevaar.

## Het probleem

De diensten van de organisatie in de cloudomgeving **reageerden moeizaam**. De aanpak van het softwareteam:
* Het schaalde **horizontaal met Kubernetes** en **vergrootte het aantal servers met een factor 10**
* Het zag de prestaties **maar met een factor 2** verbeteren

**De bottleneck vinden:**
* Duidelijk werd dat de oorzaak van het probleem een **verouderde database was die niet kon worden geschaald**
* De database kon niet gedistribueerd werken zoals in moderne architecturen

**Dilemma:**
* Overstappen op een moderne database **kon jaren duren** → Daarvoor moesten code herschreven, gegevens gemigreerd en alles getest worden
* Het verlies aan geld en tijd was onaanvaardbaar

## Gevolgen van de crisis

* Klanten klagen over **trage query's**
* De serverkosten stijgen, maar de **prestaties zijn niet bevredigend**
* Het risico op **reputatieschade** neemt toe in een concurrerende markt

## De oplossing van Rediacc

Systeemengineer Yüksel gebruikt de functie voor kruislingse back-ups van Rediacc:

![Verouderde database schalen](/img/legacy-scaling.svg)

### 1. **Regelmatige kopieën van gegevens**
* Wijzigingen in de verouderde database werden **met tussenpozen van 10-15 minuten** naar andere servers overgebracht
* **Alleen gewijzigde gegevens** worden overgebracht, niet de hele database

### 2. **Verdeling van query's**
* Leesquery's werden **over meerdere machines verdeeld**. In een cluster verdeelt Rediacc ze. Bij losse servers moet de app ze erheen sturen
* Schrijfbewerkingen bleven **in de hoofddatabase** om de consistentie te waarborgen

### 3. **Schalen tegen lage kosten**
* De verouderde database kreeg ondersteuning van extra servers **zonder dat ze werd aangepast**
* Geen nieuwe hardware nodig → **Cloudservers werden per uur gehuurd** om de kosten te optimaliseren

## Resultaat

**Betere prestaties:**
* Leesquery's worden over meerdere servers verdeeld, zodat de hoofddatabase er minder hoeft te beantwoorden
* Er kunnen meer servers voor leesquery's worden toegevoegd wanneer dat nodig is

**Kostenbeheersing:**
* Het verouderde systeem hoefde niet te worden herschreven → **De financiële middelen bleven behouden**

**Tijdwinst:**
* Er is geen herschrijving en geen overstap naar een andere database nodig
* De kopieën zijn tot 15 minuten oud. Dat past bij rapporten en zoekopdrachten, niet bij query's die de nieuwste gegevens nodig hebben
