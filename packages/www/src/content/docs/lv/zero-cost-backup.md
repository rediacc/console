---
title: "Rezerves kopijas, kas kopē tikai izmaiņas"
description: "Katru dienu veidojiet lielas datubāzes rezerves kopiju un glabājiet tikai datus, kas mainījušies kopš pēdējās izpildes."
category: Use Cases
tags:
  - backup
  - storage
subcategory: resilience
order: 7
language: lv
sourceHash: "c81d9aebd85c1470"
---

> **Veidojiet rezerves kopiju katru dienu, kopējiet tikai izmaiņas.**

**Piezīme:** šis ir **lietojuma piemērs**, kas parāda, kā Rediacc veido lielas datubāzes rezerves kopiju. Esam jaunuzņēmums, kam vēl nav maksājošu klientu, tāpēc uztveriet to kā scenāriju, kuram esam izstrādājuši produktu, nevis kā pabeigtu gadījuma izpēti. Šādam apjomam vajag Enterprise pasūtījumu, kas to atļauj: bez tāda lietotnē var būt līdz 1 TB.

## Problēma

Mehmets e-komercijas uzņēmumā vada DevOps. Komanda katru dienu veido 10 TB datubāzes **pilnu kopiju**.

**Kur vecā pieeja nestrādā:**
* Katra pilna kopija atkal nolasa, nosūta un saglabā **visus 10 TB**
* Krātuve piepildās, lai gan no dienas uz dienu mainās maz
* Kopēšana ilgst stundām un ieilgst līdz darba laikam

## Krīzes sekas

* Krātuves izmaksas IT budžetam kļuva **nepanesamas**
* Rezerves kopēšanas logi pārsniedza pieejamo apkopes laiku
* Rezerves kopēšanas laikā pasliktinājās sistēmas veiktspēja
* Nepilnīgu rezerves kopiju dēļ pieauga datu zuduma risks

## Rediacc risinājums

Mehmets atrada Rediacc. Ar to:

![Rezerves kopēšanas diagramma](/img/backup-optimization.svg)

### Vieda rezerves kopēšanas tehnoloģija
* Katru rezerves kopiju var atjaunot kā **pilnu rezerves kopiju**, bet fiziski tiek saglabāti tikai **mainītie dati**
* Piemēram, ja 10 TB datubāzē **vidēji dienā mainās 100 GB**, sistēma **saglabā tikai šos 100 GB**
* Katrs momentuzņēmums **atjaunojas tieši**, bez inkrementu ķēdes. Rediacc glabātie noslēpumi netiek atjaunoti līdzi, un tie jāiestata vēlreiz ar `rdc repo secret set`

### Galvenās priekšrocības

**1. Izmaksu ietaupījums**
* Ja dienā mainās **100 GB**, ikdienas rezerves kopijas mēneša laikā pirmajiem 10 TB pievieno **apmēram 3 TB**, bet ikdienas pilnās kopijas aizņemtu **300 TB**

**2. Darbojas ar jebkuru tehnoloģiju kopu**
* Rediacc veido rezerves kopiju visam repozitorija diskam, tāpēc tas der jebkurai datubāzei, kas tur darbojas, piemēram, **MySQL, PostgreSQL, MongoDB** vai SQL Server
* Dažādām sistēmām nevajag **atsevišķas zināšanas**

**3. Ātrāki cikli, mazāk aparatūras**
* Vēlākās rezerves kopijās augšupielādē tikai izmaiņas, tāpēc tās aizņem mazāk laika nekā pirmā
* Šajā piemērā katra vēlākā rezerves kopija kopē **par 99 % mazāk datu** nekā pilna kopija (100 GB, nevis 10 TB)

## Rezultāts

Ar Rediacc komanda:
* Šajā piemērā pēc mēneša glabā **apmēram 13 TB**, nevis 300 TB
* Standartizēja rezerves kopēšanas un atjaunošanas procesus
* Visas vajadzības dažādām datubāzu sistēmām apmierināja ar **vienu risinājumu**
