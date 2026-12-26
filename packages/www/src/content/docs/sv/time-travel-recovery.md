---
title: Återställning bakåt i tiden
description: "Få tillbaka data som raderades för flera veckor sedan ur ögonblicksbilder av ett repository, även när vanliga säkerhetskopior redan har passerat den."
category: Use Cases
tags:
  - backup
  - storage
subcategory: resilience
order: 2
language: sv
sourceHash: "e627d20115d988d3"
---

> **När andra förlorar data för alltid kan du resa tillbaka i tiden.**

**Obs:** Det här är ett **exempel på ett användningsfall** som visar hur Rediacc hanterar den här typen av problem. Rediacc är ett nystartat företag. Det här är realistiska scenarier som produkten är byggd för, inte genomförda fallstudier.

**Krisscenario:** En nyanställd **raderade av misstag** viktiga rader i din skarpa databas för 3 veckor sedan. Ditt system för säkerhetskopiering sparar bara 2 veckors historik. Med en vanlig uppsättning är dessa data borta.

## Problemet

Mehmet ansvarar för databasen för en stor e-handelsplattform. En morgon börjar kunder klaga på att gamla orderposter **inte syns** längre. Han undersöker saken. En nyanställd ingenjör hade **av misstag raderat** viktiga rader i den skarpa databasen för 3 veckor sedan, genom att **ansluta till den skarpa databasen i stället för testmiljön**. Det klassiska misstaget. Varje databasadministratör har antingen gjort det själv eller sett en nyanställd göra det.

**Befintligt system för säkerhetskopiering:**
* Fullständiga säkerhetskopior tas en gång i veckan
* **Inkrementella säkerhetskopior** sparas dagligen

**Dilemmat:** raderingen skedde **före den äldsta säkerhetskopian som fortfarande finns kvar**, så de förlorade data finns inte i någon säkerhetskopia. De dagliga säkerhetskopiorna innehåller **bara ändringarna från de senaste 2 veckorna**, så **de raderade raderna kan inte återskapas**.

## Krisens följder

På grund av de förlorade data:
* Företaget **kan inte behandla kundernas begäranden om återbetalning**
* Avvikelser uppstår i betalningssystemet
* Klagomålen sprids snabbt i sociala medier

**Resultat:**
* Kundsupporten är under **hårt tryck**
* Organisationens rykte **skadas snabbt**
* När data återskapas för hand kommer **bara en del** tillbaka

**Ytterligare utmaning:**
* För att sänka lagringskostnaderna behåller organisationen **bara de senaste 2 veckornas säkerhetskopior**
* De raderade data finns inte i de **senaste säkerhetskopiorna**

## Lösningen med Rediacc

Så här bygger Mehmet sin tidsmaskin med Rediacc:

![Time Travel Recovery](/img/time-travel-recovery.svg)

### 1. **Ögonblicksbilder**
* En strategi för säkerhetskopiering tar en ögonblicksbild av repositoryt varje timme, och en gallringspolicy behåller ögonblicksbilderna i mer än 3 veckor
* Ögonblicksbilderna täcker även tiden strax innan raderingen

### 2. **Resa tillbaka i tiden**
* Mehmet väljer en tidpunkt strax före raderingen med `rdc backup restore --at`
* Ögonblicksbilden från 3 veckor tillbaka återställs under ett nytt namn, bredvid den skarpa databasen. Hur lång tid det tar beror på storleken

### 3. **Fullständig återhämtning**
* Den återställda kopian innehåller fortfarande de raderade raderna. Mehmet kopierar tillbaka dem till den skarpa databasen
* Hemligheterna som lagras i Rediacc följer inte med vid en återställning. Mehmet anger på nytt dem som kopian behöver, med `rdc repo secret set`

## Resultat

* De raderade raderna är **tillbaka i den skarpa databasen**
* Den skarpa databasen **fortsatte att köras** under återställningen
* Varje ögonblicksbild per timme lagrade **bara de data som hade ändrats**
