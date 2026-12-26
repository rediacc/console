---
title: Skalning av äldre databaser
description: "Skala äldre databaser utan migrering genom att regelbundet kopiera data till andra servrar och fördela läsfrågorna."
category: Use Cases
tags:
  - migration
  - forking
subcategory: scaling
order: 3
language: sv
sourceHash: "2655892f756dd63a"
---

> **Din gamla databas håller dig tillbaka. Bli fri utan att ha sönder den.**

**Obs:** Det här är ett **exempel på användningsfall** som visar hur Rediacc kan lösa problemet. Rediacc är ett nystartat företag, och scenarierna är möjliga tillämpningar, inte genomförda fallstudier.

**Krisscenario:** Trots att antalet servrar ökades till 10 gånger så många med Kubernetes blev prestandan bara 2 gånger så bra. Kunderna klagade på långsamma frågor, kostnaderna steg utan tillfredsställande resultat och anseendet stod på spel.

## Problemet

Organisationens tjänster i molnet **hade svårt att svara**. Som lösning gjorde programvaruteamet följande:
* Utförde **horisontell skalning med Kubernetes** och **ökade antalet servrar till 10 gånger så många**
* Prestandan blev ändå **bara 2 gånger så bra**

**Att hitta flaskhalsen:**
* Man förstod att källan till problemet var en **äldre databas som inte går att skala**
* Databasen kunde inte arbeta distribuerat som i moderna arkitekturer

**Dilemmat:**
* Att migrera till en modern databas **kunde ta flera år** → Det krävde omskriven kod, datamigrering och tester
* Kostnaden och tidsförlusten var oacceptabla

## Krisens följder

* Kunderna klagar på **långsamma frågor**
* Serverkostnaderna ökar, men **prestandan är inte tillfredsställande**
* Risken att **förlora anseende** ökar på en marknad med hård konkurrens

## Lösningen med Rediacc

Systemingenjören Yüksel använder Rediaccs funktion för säkerhetskopiering mellan maskiner:

![Skalning av en äldre databas](/img/legacy-scaling.svg)

### 1. **Regelbundna datakopior**
* Ändringarna i den äldre databasen fördes över till andra servrar **med 10-15 minuters mellanrum**
* **Bara ändrade data** förs över, inte hela databasen

### 2. **Fördelning av frågor**
* Läsfrågor **fördelades över flera maskiner**. I ett kluster sprider Rediacc dem. På enskilda servrar måste appen skicka dem dit
* Skrivningar hölls kvar **i huvuddatabasen** för att hålla data konsistenta

### 3. **Skalning till låg kostnad**
* Den äldre databasen fick stöd av extra servrar **utan att ändras**
* Ingen ny hårdvara behövde köpas in → **Molnservrar hyrdes per timme** för att hålla nere kostnaden

## Resultat

**Bättre prestanda:**
* Läsfrågorna sprids över flera servrar, så huvuddatabasen får färre att besvara
* Fler servrar för läsfrågor kan läggas till vid behov

**Kostnadskontroll:**
* Det äldre systemet behövde inte skrivas om → **De ekonomiska resurserna bevarades**

**Vunnen tid:**
* Varken en omskrivning eller ett byte till en annan databas behövs
* Kopiorna är upp till 15 minuter gamla. Det passar rapporter och sökningar, inte frågor som behöver de allra senaste data
