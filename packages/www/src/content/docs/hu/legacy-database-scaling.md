---
title: Régi adatbázisok skálázása
description: "Régi adatbázisok skálázása átállás nélkül: az adatok rendszeres átmásolása más kiszolgálókra és az olvasási lekérdezések elosztása."
category: Use Cases
tags:
  - migration
  - forking
subcategory: scaling
order: 3
language: hu
sourceHash: "2655892f756dd63a"
---

> **A régi adatbázisa visszatartja Önt. Szabaduljon ki, anélkül hogy tönkretenné.**

**Megjegyzés:** Ez egy **felhasználási példa**, amely bemutatja, hogyan oldhatja meg a Rediacc ezt a problémát. A Rediacc induló vállalkozás, ezek a forgatókönyvek lehetséges alkalmazások, nem lezárt esettanulmányok.

**Válsághelyzet:** Bár a kiszolgálókat Kubernetesszel 10-szeresére skálázták, a teljesítmény csak 2-szeresére javult. Az ügyfelek a lassú lekérdezésekre panaszkodtak, a költségek kielégítő eredmény nélkül nőttek, és a hírnév is veszélybe került.

## A probléma

A szervezet felhőkörnyezetben futó szolgáltatásai **alig tudtak válaszolni**. Megoldásként a szoftvercsapat:
* **Horizontális skálázást végzett Kubernetesszel**, és **a kiszolgálók számát 10-szeresére növelte**
* A teljesítmény **csak 2-szeresére** javult

**A szűk keresztmetszet felderítése:**
* Kiderült, hogy a probléma forrása egy **nem skálázható régi adatbázis**
* Az adatbázis nem tudott elosztott módon működni, mint a modern architektúrákban

**A dilemma:**
* A modern adatbázisra való átállás **évekig is eltarthatott volna** → kódátírást, adatmigrációt és tesztelési folyamatokat igényelt
* A költség és az időveszteség elfogadhatatlan volt

## A válság hatása

* Az ügyfelek a **lassú lekérdezési idők** miatt panaszkodnak
* A kiszolgálóköltségek nőnek, de **a teljesítmény nem kielégítő**
* Versenypiacon nő a **hírnévvesztés** kockázata

## A Rediacc megoldása

Yüksel rendszermérnök a Rediacc gépek közötti mentési funkcióját használja:

![Régi adatbázis skálázása](/img/legacy-scaling.svg)

### 1. **Rendszeres adatmásolatok**
* A régi adatbázis változásai **10-15 percenként** kerültek át más kiszolgálókra
* **Csak a megváltozott adatok** kerülnek átvitelre, nem a teljes adatbázis

### 2. **Lekérdezések elosztása**
* Az olvasási lekérdezéseket **több gép között osztották el**. Fürtben a Rediacc osztja el őket. Különálló kiszolgálóknál az alkalmazásnak kell odaküldenie őket
* Az írási műveletek a konzisztencia érdekében **a fő adatbázisban** maradtak

### 3. **Skálázás alacsony költséggel**
* A régi adatbázist **módosítás nélkül** egészítették ki további kiszolgálókkal
* Nem volt szükség új hardver beszerzésére → a költségek optimalizálására **felhőkiszolgálókat béreltek óránként**

## Eredmény

**Teljesítménynövekedés:**
* Az olvasási lekérdezések több kiszolgáló között oszlanak meg, így a fő adatbázisnak kevesebbet kell megválaszolnia
* Szükség esetén további kiszolgálók adhatók az olvasási lekérdezésekhez

**Költségkontroll:**
* A régi rendszert nem kellett átírni → **a pénzügyi források megmaradtak**

**Időnyereség:**
* Sem átírásra, sem másik adatbázisra való átállásra nincs szükség
* A másolatok legfeljebb 15 percesek. Ez megfelel a jelentésekhez és keresésekhez, de nem olyan lekérdezésekhez, amelyeknek a legfrissebb adat kell
