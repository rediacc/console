---
title: "Sikkerhedskopier, der kun kopierer det ændrede"
description: "Sikkerhedskopiér en stor database hver dag, og gem kun de data, der er ændret siden sidste kørsel."
category: Use Cases
tags:
  - backup
  - storage
subcategory: resilience
order: 7
language: da
sourceHash: "c81d9aebd85c1470"
---

> **Sikkerhedskopiér hver dag, og kopiér kun det ændrede.**

**Bemærk:** Dette er et **eksempel på en anvendelse**, der viser, hvordan Rediacc sikkerhedskopierer en stor database. Vi er en startup uden betalende kunder endnu, så se det som et scenarie, vi har designet produktet til, ikke som en færdig kundecase. En sådan størrelse kræver en Enterprise-ordre, der tillader det: uden den kan en app rumme op til 1 TB.

## Problemet

Mehmet står for DevOps i en e-handelsvirksomhed. Teamet tager hver dag en **fuld kopi** af sin database på 10 TB.

**Her kommer den gamle metode til kort:**
* Hver fuld kopi læser, sender og gemmer **alle 10 TB igen**
* Lagerpladsen fyldes op, selv om kun lidt ændrer sig fra dag til dag
* En kopi tager timer og løber ind i arbejdstiden

## Følgerne

* Udgifterne til lagerplads blev **uholdbare** for it-budgettet
* Tidsvinduet til sikkerhedskopiering oversteg den tilgængelige tid til vedligeholdelse
* Systemets ydeevne faldt under sikkerhedskopieringen
* Risikoen for datatab steg på grund af ufuldstændige sikkerhedskopier

## Rediaccs løsning

Mehmet fandt Rediacc. Med Rediacc sker der følgende:

![Diagram over sikkerhedskopiering](/img/backup-optimization.svg)

### Smart teknologi til sikkerhedskopiering
* Hver sikkerhedskopi kan gendannes som en **fuld sikkerhedskopi**, men kun **ændrede data** gemmes fysisk
* Er der for eksempel **gennemsnitligt 100 GB daglige ændringer** i en database på 10 TB, **registrerer systemet kun de 100 GB**
* Hvert snapshot **gendannes direkte**, uden en kæde af trinvise kopier. Hemmeligheder, der er gemt i Rediacc, følger ikke med tilbage og skal sættes igen med `rdc repo secret set`

### De vigtigste fordele

**1. Lavere udgifter**
* Med **100 GB** daglige ændringer lægger en måneds daglige sikkerhedskopier **cirka 3 TB** oven i de første 10 TB, i stedet for **300 TB** med daglige fulde kopier

**2. Virker med alle teknologistakke**
* Rediacc sikkerhedskopierer hele disken for et repository og virker derfor med enhver database, der kører dér, for eksempel **MySQL, PostgreSQL, MongoDB** eller SQL Server
* Der kræves ikke **særskilt viden** om forskellige systemer

**3. Hurtigere forløb, mindre hardware**
* Senere sikkerhedskopier uploader kun det ændrede, så de tager kortere tid end den første
* I dette eksempel kopierer hver senere sikkerhedskopi **99 % færre data** end en fuld kopi (100 GB i stedet for 10 TB)

## Resultatet

Med Rediacc:
* Gemmer teamet **cirka 13 TB** efter en måned i dette eksempel, i stedet for 300 TB
* Har teamet standardiseret processerne for sikkerhedskopiering og gendannelse
* Har teamet dækket alle sine behov med **én løsning** til forskellige databasesystemer
