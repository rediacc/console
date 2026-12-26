---
title: Dynamisk skalning av resurser
description: Bygg en molnarkitektur med obegränsad flexibilitet för AI-träning och dynamiska arbetslaster.
category: Use Cases
tags:
  - storage
  - operations
subcategory: scaling
order: 1
language: sv
sourceHash: "ba3896538af7b133"
---

> **Är din molnarkitektur stel? Bygg med obegränsad flexibilitet.**

**Obs:** Det här är ett **exempel på användningsfall** som visar hur Rediacc kan lösa problemet. Rediacc är ett nystartat företag, och scenarierna är möjliga tillämpningar, inte genomförda fallstudier.

**Krisscenario:** Träningstiderna för AI **blev 2-3 gånger längre** och projekten försenades. Ingenjörerna förlorade mycket produktivitet medan de väntade på resurser, vilket hotade organisationens konkurrensfördel.

## Problemet

Organisationens programvaruingenjörer har prestandaproblem med **egna servrar** som används för **träning av AI-modeller**:
* Under **kontorstid** (08.00-17.00) når belastningen på servrarna 99 % av kapaciteten
* Träningen kräver mycket processorkraft, och hårdvaran **räcker inte till** för den

**Jakten på en lösning:**
* En serveruppgradering anses **inte lämplig** eftersom servrarna bara används **6-7 timmar per dag**
* Man överväger att flytta till molnet, men **kostnaden för dataöverföring** och **svårigheter med synkronisering** står i vägen

## Krisens följder

* Träningstiderna för AI **blir 2-3 gånger längre** och projekten försenas
* Ingenjörerna **förlorar produktivitet** medan de väntar på resurser
* Organisationen riskerar att **gradvis förlora sin konkurrensfördel**

## Lösningen med Rediacc

Systemingenjören Yüksel tar fram **en hybridmodell** med Rediacc:

![Skalning med hybridmoln](/img/hybrid-cloud-scaling.svg)

### 1. **Direkt flytt till molnet**
* Under kontorstid klonas de egna tjänsterna till molnet **med alla data och konfigurationer**

### 2. **Dynamisk skalning**
* Servrar i molnet hyrs **i den mängd som AI-träningen behöver**
* Processorkraften ökar med antalet hyrda servrar

### 3. **Synkronisering på natten**
* När arbetsdagen är slut **hämtar teamet tillbaka molnkopian** till den egna miljön
* Ingenjörer som arbetar på natten fortsätter med **aktuella data**

## Resultat

**Kostnadsfördel:**
* Molnservrar hyrs **per timme**, bara när de behövs
* Behovet av att uppgradera de egna servrarna **försvann**

**Bättre prestanda:**
* Träningen körs på hyrda servrar och väntar inte längre på de egna
* Ingenjörerna väntar inte längre på en ledig server under kontorstid

**Flexibelt arbete:**
* Den hämtade kopian ersätter den egna, så arbetet sker på **en sida i taget**
* Nattskiftet arbetar med **läget vid den senaste hämtningen**
