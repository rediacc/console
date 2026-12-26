---
title: "Back-ups die alleen kopiëren wat is veranderd"
description: "Maak elke dag een back-up van een grote database en sla alleen de gegevens op die sinds de vorige uitvoering zijn veranderd."
category: Use Cases
tags:
  - backup
  - storage
subcategory: resilience
order: 7
language: nl
sourceHash: "c81d9aebd85c1470"
---

> **Elke dag een back-up, alleen kopiëren wat is veranderd.**

**Let op:** Dit is een **voorbeeld van een toepassing** dat laat zien hoe Rediacc een back-up maakt van een grote database. Wij zijn een startup die nog geen betalende klanten heeft, dus zie dit als een scenario waarvoor we het product hebben ontworpen, niet als een afgerond praktijkvoorbeeld. Voor zo'n omvang is een Enterprise-bestelling nodig die dat toestaat: zonder die kan een app tot 1 TB bevatten.

## Het probleem

Mehmet leidt DevOps bij een e-commercebedrijf. Het team maakt elke dag een **volledige kopie** van de database van 10 TB.

**Waar de oude aanpak vastloopt:**
* Elke volledige kopie leest, verzendt en bewaart **alle 10 TB opnieuw**
* De opslag raakt vol, hoewel er van dag tot dag weinig verandert
* Een kopie duurt uren en loopt door in de werktijd

## Gevolgen van de crisis

* De opslagkosten werden voor het IT-budget **niet meer te dragen**
* De back-upvensters overschreden de beschikbare onderhoudstijd
* De systeemprestaties daalden tijdens back-ups
* Het risico op gegevensverlies nam toe door onvolledige back-ups

## De oplossing van Rediacc

Mehmet vond Rediacc. Daarmee:

![Back-updiagram](/img/backup-optimization.svg)

### Slimme back-uptechnologie
* Elke back-up is te herstellen als een **volledige back-up**, maar alleen de **veranderde gegevens** worden fysiek opgeslagen
* Zijn er bijvoorbeeld **gemiddelde dagelijkse wijzigingen van 100 GB** in een database van 10 TB, dan **legt het systeem alleen die 100 GB vast**
* Elke snapshot **is direct te herstellen**, zonder een keten van incrementele back-ups. Geheimen die in Rediacc zijn opgeslagen, komen daarbij niet terug en stelt u opnieuw in met `rdc repo secret set`

### Belangrijkste voordelen

**1. Kostenbesparing**
* Bij **100 GB** aan dagelijkse wijzigingen voegt een maand van dagelijkse back-ups **ongeveer 3 TB** toe aan de eerste 10 TB, in plaats van **300 TB** aan dagelijkse volledige kopieën

**2. Werkt met elke stack**
* Rediacc maakt een back-up van de hele schijf van een repository en werkt dus met elke database die daar draait, bijvoorbeeld **MySQL, PostgreSQL, MongoDB** of SQL Server
* Er is geen **aparte kennis** nodig voor verschillende systemen

**3. Snellere cycli, minder hardware**
* Latere back-ups uploaden alleen wat is veranderd en duren daardoor korter dan de eerste
* In dit voorbeeld kopieert elke latere back-up **99% minder gegevens** dan een volledige kopie (100 GB in plaats van 10 TB)

## Resultaat

Met Rediacc heeft het team:
* In dit voorbeeld na een maand **ongeveer 13 TB** in gebruik, in plaats van 300 TB
* Gestandaardiseerde processen voor back-up en herstel
* Aan alle behoeften voldaan met **één enkele oplossing** voor verschillende databasesystemen
