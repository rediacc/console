---
title: Dynamisch schalen van resources
description: Bouw een cloudarchitectuur met onbeperkte flexibiliteit voor AI-training en wisselende workloads.
category: Use Cases
tags:
  - storage
  - operations
subcategory: scaling
order: 1
language: nl
sourceHash: "ba3896538af7b133"
---

> **Is uw cloudarchitectuur star? Bouw met onbeperkte flexibiliteit.**

**Let op:** dit is een **voorbeeld van een toepassing** dat laat zien hoe Rediacc dit probleem kan oplossen. Rediacc is een startup, en deze scenario's zijn mogelijke toepassingen, geen afgeronde praktijkvoorbeelden.

**Crisisscenario:** de trainingstijden voor AI werden **2 tot 3 keer zo lang**, waardoor projecten vertraging opliepen. Ontwikkelaars verloren veel productiviteit terwijl ze op resources wachtten, wat de concurrentiepositie van de organisatie bedreigde.

## Het probleem

De software-ontwikkelaars van de organisatie ondervinden prestatieproblemen met **on-premise-servers** die worden gebruikt voor het **trainen van AI-modellen**:
* Tijdens **kantooruren** (08:00-17:00) bereiken de verzoeken aan de servers 99% van de capaciteit
* De training vraagt veel rekenkracht, en de hardware **is daarvoor niet toereikend**

**Zoektocht naar een oplossing:**
* De kosten van een serverupgrade worden **niet passend geacht** vanwege **6 tot 7 uur gebruik per dag**
* Migratie naar de cloud wordt overwogen, maar de **kosten van gegevensoverdracht** en de **problemen met synchronisatie** staan in de weg

## Gevolgen van de crisis

* De trainingstijden voor AI worden **2 tot 3 keer zo lang**, projecten lopen vertraging op
* Ontwikkelaars lijden **productiviteitsverlies** terwijl ze op resources wachten
* De organisatie loopt het risico **geleidelijk haar concurrentievoordeel te verliezen**

## De oplossing van Rediacc

Systeemengineer Yüksel ontwikkelt met Rediacc **een hybride model**:

![Hybride schalen in de cloud](/img/hybrid-cloud-scaling.svg)

### 1. **Directe migratie naar de cloud**
* Tijdens kantooruren worden on-premise-diensten **met alle gegevens en configuraties** naar de cloud gekloond

### 2. **Dynamisch schalen**
* In de cloudomgeving worden servers gehuurd, **zoveel als nodig is voor de AI-training**
* De rekenkracht groeit met het aantal gehuurde servers

### 3. **Synchronisatie in de nacht**
* Aan het einde van de werkdag **haalt het team de kopie in de cloud terug** naar de on-premise-omgeving
* Ontwikkelaars die 's nachts werken, gaan verder met **actuele gegevens**

## Resultaat

**Kostenvoordeel:**
* Cloudservers worden **per uur** gehuurd, alleen zolang ze nodig zijn
* De noodzaak om de on-premise-servers te upgraden **is verdwenen**

**Betere prestaties:**
* De training draait op gehuurde servers en wacht niet meer op de on-premise-servers
* Ontwikkelaars wachten tijdens kantooruren niet meer op een vrije server

**Flexibel werken:**
* De teruggehaalde kopie vervangt de on-premise-kopie, dus er wordt aan **één kant tegelijk** gewerkt
* De nachtploeg werkt met **de stand van de laatste pull**
