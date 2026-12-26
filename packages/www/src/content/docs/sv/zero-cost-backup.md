---
title: "Säkerhetskopior som bara kopierar det som ändrats"
description: "Säkerhetskopiera en stor databas varje dag och lagra bara de data som har ändrats sedan förra körningen."
category: Use Cases
tags:
  - backup
  - storage
subcategory: resilience
order: 7
language: sv
sourceHash: "c81d9aebd85c1470"
---

> **Säkerhetskopiera varje dag, kopiera bara det som ändrats.**

**Obs:** Det här är ett **exempel på ett användningsfall** som visar hur Rediacc säkerhetskopierar en stor databas. Vi är ett nystartat företag utan betalande kunder ännu, så se det som ett scenario som vi har utformat produkten för, inte som en färdig fallstudie. En sådan storlek kräver en Enterprise-beställning som tillåter det: utan en sådan kan en app rymma upp till 1 TB.

## Problemet

Mehmet ansvarar för DevOps på ett e-handelsföretag. Teamet tar varje dag en **fullständig kopia** av sin databas på 10 TB.

**Där det gamla arbetssättet brister:**
* Varje fullständig kopia läser, skickar och lagrar **alla 10 TB igen**
* Lagringen blir full, trots att lite ändras från en dag till nästa
* En kopia tar flera timmar och går in på arbetstiden

## Konsekvenserna

* Lagringskostnaderna blev **ohållbara** för IT-budgeten
* Tiden för säkerhetskopiering översteg den tillgängliga underhållstiden
* Systemets prestanda försämrades under säkerhetskopieringen
* Risken för dataförlust ökade på grund av ofullständiga säkerhetskopior

## Lösningen med Rediacc

Mehmet hittade Rediacc. Med det:

![Diagram över säkerhetskopiering](/img/backup-optimization.svg)

### Smart teknik för säkerhetskopiering
* Varje säkerhetskopia kan återställas som en **fullständig säkerhetskopia**, men bara **ändrade data** lagras fysiskt
* Om till exempel **i genomsnitt 100 GB ändras per dag** i en databas på 10 TB **registrerar systemet bara dessa 100 GB**
* Varje ögonblicksbild **återställs direkt**, utan en kedja av inkrement. Hemligheter som lagras i Rediacc följer inte med tillbaka utan ställs in på nytt med `rdc repo secret set`

### Viktiga fördelar

**1. Lägre kostnader**
* Med **100 GB** ändringar per dag lägger en månads dagliga säkerhetskopior till **ungefär 3 TB** till de första 10 TB, i stället för **300 TB** med dagliga fullständiga kopior

**2. Fungerar med alla tekniska miljöer**
* Rediacc säkerhetskopierar hela disken för ett repository, så det fungerar med alla databaser som körs där, till exempel **MySQL, PostgreSQL, MongoDB** eller SQL Server
* Du behöver ingen **särskild kunskap** för varje system

**3. Snabbare omgångar, mindre hårdvara**
* Senare säkerhetskopior laddar bara upp det som har ändrats, så de tar kortare tid än den första
* I det här exemplet kopierar varje senare säkerhetskopia **99 % mindre data** än en fullständig kopia (100 GB i stället för 10 TB)

## Resultat

Med Rediacc kan teamet:
* Lagra **ungefär 13 TB** efter en månad i det här exemplet, i stället för 300 TB
* Arbeta på ett enhetligt sätt med säkerhetskopiering och återställning
* Täcka alla sina behov med **en enda lösning** för olika databassystem
