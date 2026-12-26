---
title: Helyreállítás időutazással
description: "A hetekkel korábban törölt adatok visszanyerése az adattár pillanatképeiből, még akkor is, ha a szokásos mentések már túlhaladtak rajtuk."
category: Use Cases
tags:
  - backup
  - storage
subcategory: resilience
order: 2
language: hu
sourceHash: "e627d20115d988d3"
---

> **Amikor mások örökre elveszítik az adataikat, Ön visszautazhat az időben.**

**Megjegyzés:** Ez egy **felhasználási példa**, amely azt mutatja be, hogyan kezeli a Rediacc az ilyen problémát. A Rediacc induló vállalkozás. Ezek valósághű helyzetek, amelyekre a termék készült, nem lezárt esettanulmányok.

**Válsághelyzet:** Egy új munkatárs 3 héttel ezelőtt **véletlenül törölt** kritikus sorokat az éles adatbázisból. A mentési rendszer csak 2 hét előzményt őriz meg. Szokásos felállásban ezek az adatok elvesztek.

## A probléma

Mehmet egy nagy webáruház-platform adatbázisát üzemelteti. Egy reggel az ügyfelek panaszkodni kezdenek, hogy a korábbi rendelési adatok **már nem láthatók**. Utánajár. Egy frissen felvett mérnök 3 héttel korábban **véletlenül törölt** kritikus sorokat az éles adatbázisból, mert **a tesztkörnyezet helyett az éles adatbázishoz kapcsolódott**. Klasszikus hiba. Minden adatbázis-adminisztrátor elkövette már maga, vagy látta, hogy egy új kolléga elköveti.

**A meglévő mentési rendszer:**
* Teljes mentés hetente egyszer készül
* **Növekményes mentések** naponta készülnek

**A dilemma:** a törlés **a legrégebbi, még megőrzött mentés előtt** történt, ezért az elveszett adatok egyetlen mentési fájlban sincsenek meg. A napi mentések **csak az utolsó 2 hét változásait tartalmazzák**, így **a törölt sorok nem állíthatók vissza**.

## A válság hatása

Az elveszett adatok miatt:
* A cég **nem tudja feldolgozni** az ügyfelei **visszatérítési kérelmeit**
* Ellentmondások jelennek meg a fizetési rendszerben
* A panaszok gyorsan terjednek a közösségi médiában

**Következmények:**
* Az ügyfélszolgálat **óriási nyomás** alatt van
* A szervezet hírneve **gyorsan sérül**
* A kézi adatmentés **csak az adatok egy részét** hozza vissza

**További nehézség:**
* A tárolási költségek csökkentése érdekében a szervezet **csak az utolsó 2 hét mentéseit** őrzi meg
* A törölt adatok nincsenek benne a **friss mentésekben**

## A Rediacc megoldása

Íme az időgép, amelyet Mehmet a Rediacc segítségével épít fel:

![Time Travel Recovery](/img/time-travel-recovery.svg)

### 1. **Pillanatképek**
* Egy mentési stratégia óránként pillanatképet készít az adattárról, egy megőrzési irányelv pedig 3 hétnél tovább megőrzi a pillanatképeket
* Ezek a pillanatképek az adatok törlése előtti pillanatokat is lefedik

### 2. **Visszautazás az időben**
* Mehmet az `rdc backup restore --at` paranccsal kiválaszt egy, a törlés előtti időpontot
* A 3 héttel korábbi pillanatkép új néven, az éles adatbázis mellé áll vissza. Hogy ez mennyi ideig tart, a méretétől függ

### 3. **Teljes helyreállítás**
* A visszaállított másolatban még megvannak a törölt sorok. Mehmet visszamásolja őket az éles adatbázisba
* A visszaállítás nem hozza vissza a Rediaccban tárolt titkokat. A másolathoz szükséges titkokat Mehmet újra beállítja az `rdc repo secret set` paranccsal

## Eredmény

* A törölt sorok **újra az éles adatbázisban vannak**
* Az éles adatbázis a visszaállítás alatt **folyamatosan futott**
* Minden óránkénti pillanatkép **csak a megváltozott adatokat** tárolta
