---
title: Savstarpējo rezerves kopiju stratēģija
description: "Rezerves kopija neder, ja tā pazūd kopā ar ierīci. Rediacc replicē momentuzņēmumus uz atsevišķu ierīci, lai viena diska kļūme neaizrautu līdzi visu."
category: Use Cases
tags:
  - backup
  - migration
subcategory: resilience
order: 5
language: lv
sourceHash: "f117f85c835ef55c"
---

> **Ja notiek nelaime, vai jūsu dati izdzīvos? Glabājiet kopiju citā ierīcē.**

**Piezīme:** šis ir **lietojuma piemērs**, kas parāda, kā Rediacc var atrisināt šo problēmu. Šie scenāriji ir iespējami lietojumi, nevis īstenoti klientu projekti.

**Krīzes scenārijs:** no klienta zvana kļūst zināms par darbības pārtraukumu: **diska kļūme**. Attālā rezerves kopiju servera pēdējā kopija ir **3 nedēļas veca**. Vairāku nedēļu datu vairs nav.

## Problēma

Turēt vienīgo rezerves kopiju tajā pašā ierīcē, kur aizsargājamie dati, nav stratēģija. Viens notikums var iznīcināt abus:
* aparatūras atteices;
* kiberuzbrukumi;
* fiziskas katastrofas, piemēram, karš, zemestrīce, ugunsgrēks, plūdi;
* kļūda, kas izdzēš visu ierīci.

**Risinājuma meklējumi:**
* tiek nolemts 20 TB datu rezerves kopiju veidot **attālā serverī**;
* taču pilna kopija ar tradicionālām metodēm prasa **2 nedēļas** un aizpilda savienojumu.

## Krīzes sekas

Pēc klienta zvana:
* tiek pamanīts, ka **pakalpojumi nedarbojas**;
* tiek konstatēta **diska kļūme**;
* pārbaudot attālo rezerves kopiju serveri, kļūst skaidrs, ka **pēdējā rezerves kopija izveidota pirms 3 nedēļām**.

**Rezultāts:**
* manuālie diska atkopšanas mēģinājumi **neizdodas**;
* 3 nedēļu datu zuduma dēļ **klienti atsakās no līgumiem**;
* organizācijas **reputācija ir nopietni cietusi**.

## Rediacc risinājums

![Cross Backup Strategy](/img/cross-backup.svg)

### 1. **Pirmā rezerves kopija**
* Pirmā 20 TB datu pārsūtīšana uz attālo serveri aizņem 2 nedēļas.

### 2. **Savstarpējās rezerves kopijas katru stundu**
* Katru stundu kopija otrā ierīcē tiek **atjaunināta**, taču tiek pārsūtīti **tikai mainītie dati**.

### 3. **Sagatavošanās katastrofas scenārijiem**
* Datu rezerves kopijas var veidot pat serveros **citos kontinentos**.
* Ja galvenā ierīce pārstāj darboties, otrā ierīcē var palaist kopiju no pēdējās ikstundas izpildes.

## Rezultāts

**Laika ietaupījums:**
* pēc pirmās pārsūtīšanas katra izpilde sūta **tikai mainītos datus**, nevis atkal visus 20 TB;
* kļūmes gadījumā var zust izmaiņas kopš pēdējās izpildes, **līdz 1 stundai**, ja izpildes beidzas laikā.

**Izmaksu samazinājums:**
* katra ikstundas izpilde izmanto tikai tik lielu joslas platumu, cik vajag tās izmaiņām.

**Darbības nepārtrauktība:**
* ja galvenais serveris pārstāj darboties, kopiju palaiž otrā serverī. Cik ilgi tas aizņem, ir atkarīgs no lietotnes.
