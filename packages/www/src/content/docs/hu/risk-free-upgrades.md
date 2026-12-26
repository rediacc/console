---
title: Kockázatmentes frissítések
description: Tesztelje az adatbázis-frissítéseket kockázat nélkül azonnali forkokkal, ütemezett mentésekkel és előléptetéssel.
category: Use Cases
tags:
  - forking
  - backup
subcategory: resilience
order: 4
language: hu
sourceHash: "723b6fe2c2aba9e6"
---

> **Teszteljen mindent. Ne kockáztasson semmit. Frissítsen magabiztosan.**

Rövid megjegyzés: a Rediacc szoftvert még egyetlen ügyfél sem használja éles környezetben. Ez egy felhasználási példa, amely azt mutatja be, hogyan kezeli az architektúra ezt a helyzetet a gyakorlatban, nem egy valós telepítés esettanulmánya. Ekkora mérethez olyan Enterprise megrendelés kell, amely ezt megengedi: enélkül egy alkalmazás legfeljebb 1 TB lehet.

**Válsághelyzet:** Egy adatbázis-frissítés közben **váratlan hiba** történt, amely sem a régi verzióra való visszatérést, sem az újra való továbblépést nem tette lehetővé. Az ügyfelek nem érték el a rendszereket, és több mint 5000 alkalmazott nem tudott dolgozni. Az egyetlen kiút a teljes rendszer-visszaállítás volt, ami órákig tartó mérnöki munkába került, miközben az üzlet állt.

## A probléma

Mehmet olyan éles adatbázisokat kezel, amelyek leállását a csapata nem engedheti meg magának. Ma egy **100 TB-os PostgreSQL adatbázist frissít a 13-as verzióról a 14-esre**. A terve:

1. **Biztonsági mentés készítése** → Az adatmennyiség miatt azonban a mentés **több napig** tart
2. **A frissítés elvégzése hétvégén** → Az osztályokat értesítik a **szombat 01:00-05:00** közötti leállásról

## A válság hatása

* A frissítés közben **váratlan hiba** történik
* Az adatbázis **sem a régi verzióra nem tud visszatérni, sem az újra továbblépni**
* Még a külső támogató csapatok sem tudják megoldani a problémát

**Következmények:**
* Az ügyfelek **nem érik el a fizetési és megrendelési rendszereket**
* A szervezet alkalmazottai (**több mint 5000 ember**) nem tudnak dolgozni
* **Hírnévromlás** és egyre több panasz

**Átmeneti megoldás:**
* A legutóbbi mentést **egy új kiszolgálóra** töltik be → **A hardverköltség megduplázódik**
* A csütörtöki és pénteki adatok **csak az éles környezetben** vannak, így adatvesztés történik
* **Két, eltérő verziójú adatbázis** jön létre → Egyre több az eltérés

## A Rediacc megoldása

Ez változik a Rediacc használatával:

![Kockázatmentes frissítések](/img/risk-free-upgrades.svg)

### 1. **Azonnali klónozás**
* A **100 TB-os adatbázis klónja másodpercek alatt elkészül**
* A frissítési tesztek **az éles rendszer érintése nélkül** futnak

### 2. **Ütemezett biztonsági mentések**
* Egy óránkénti [mentési stratégia](/hu/docs/backup-restore-schedules) minden órára visszaállítási pontot őriz, és minden futás csak a megváltozott cellákat tölti fel
* A próba sikertelen lépése friss forkból ismételhető meg; a mentések az éles rendszer visszaállítási pontjai, nem annak nyilvántartása, melyik lépés hibázott

### 3. **Előléptetés**
* Ha a frissítés a forkon meghiúsul, **az éles környezet nem sérül**
* Ha sikerül, az `rdc repo promote` a fork adatait az éles adattár identitása alá cseréli, és a régi adatokat mentési forkként megőrzi, így annak a forknak az előléptetése visszaállítja a korábbit
* Az előléptetés a csere idejére mindkét adattárat leállítja, és azok az írások, amelyeket az éles rendszer a fork után végzett, nincsenek benne az előléptetett adatokban, hacsak a frissítést nem ismétlik meg az éles adattáron, vagy előbb be nem fagyasztják az írásokat (`rdc repo freeze`)

## Eredmény

**Idő- és költségmegtakarítás:**
* A próbához szükséges teljes másolat **többnapos mentés helyett másodpercek** alatt elkészült; a 100 TB első mentése továbbra is annyi ideig tart, mint a feltöltés

**Kockázatmentes frissítés:**
* A hibák először a forkon derültek ki, **még mielőtt az éles rendszerhez hozzányúltak volna**

**Rövid, tervezett leállás:**
* Az egyetlen kiesés az előléptetés leállítása és cseréje, egy hétvégi karbantartási ablak helyett
