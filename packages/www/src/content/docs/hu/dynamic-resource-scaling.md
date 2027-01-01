---
title: Dinamikus erőforrás-skálázás
description: Építsen korlátlanul rugalmas felhőarchitektúrát AI-tanításhoz és dinamikus munkaterhelésekhez.
category: Use Cases
tags:
  - storage
  - operations
subcategory: scaling
order: 1
language: hu
sourceHash: "ba3896538af7b133"
---

> **Merev a felhőarchitektúrája? Építsen korlátlanul rugalmasat.**

**Megjegyzés:** Ez egy **felhasználási példa**, amely bemutatja, hogyan oldhatja meg a Rediacc ezt a problémát. A Rediacc induló vállalkozás, ezek a forgatókönyvek lehetséges alkalmazások, nem lezárt esettanulmányok.

**Válsághelyzet:** Az AI-tanítás ideje **2-3-szorosára nőtt**, ami projektcsúszásokat okozott. A mérnökök jelentős termelékenységcsökkenést éltek meg, miközben az erőforrásokra vártak, ez pedig a szervezet versenyelőnyét veszélyeztette.

## A probléma

A szervezet szoftvermérnökei teljesítménygondokkal küzdenek az **AI-modellek tanítására** használt **helyben üzemeltetett** kiszolgálókon:
* **Munkaidőben** (08:00-17:00) a kiszolgálókérések elérik a kapacitás 99%-át
* A tanítás nagy számítási teljesítményt igényel, és a hardver **nem elég** hozzá

**Megoldáskeresés:**
* A kiszolgálók bővítésének költségét a **napi 6-7 órás használat** miatt **nem tartják megfelelőnek**
* Bár a felhőbe költöztetés is szóba kerül, az **adatátviteli költség** és a **szinkronizálási nehézségek** akadályt jelentenek

## A válság hatása

* Az AI-tanítás ideje **2-3-szorosára nő**, a projektek csúsznak
* A mérnökök **termelékenysége csökken**, miközben az erőforrásokra várnak
* A szervezet azt kockáztatja, hogy **fokozatosan elveszíti versenyelőnyét**

## A Rediacc megoldása

Yüksel rendszermérnök **hibrid modellt** alakít ki a Rediacc segítségével:

![Hibrid felhőskálázás](/img/hybrid-cloud-scaling.svg)

### 1. **Azonnali költöztetés a felhőbe**
* Munkaidőben a csapat **minden adattal és konfigurációval együtt** a felhőbe klónozza a helyben üzemeltetett szolgáltatásokat

### 2. **Dinamikus skálázás**
* A felhőkörnyezetben annyi kiszolgálót bérelnek, **amennyi az AI-tanításhoz szükséges**
* A számítási teljesítmény a bérelt kiszolgálók számával nő

### 3. **Éjszakai szinkronizálás**
* A munkanap végén a csapat **visszahúzza a felhőbeli másolatot** a helyi környezetbe
* Az éjszaka dolgozó mérnökök **naprakész adatokkal** folytatják a munkát

## Eredmény

**Költségelőny:**
* A felhőkiszolgálókat **óradíjban** bérlik, csak amíg szükség van rájuk
* A helyi kiszolgálók bővítésének szükségessége **megszűnt**

**Teljesítménynövekedés:**
* A tanítás bérelt kiszolgálókon fut, és már nem vár a helyiekre
* A mérnökök munkaidőben már nem várnak szabad kiszolgálóra

**Rugalmas munkavégzés:**
* A visszahúzott másolat felváltja a helyit, így a munka egyszerre **csak az egyik oldalon** folyik
* Az éjszakai műszak **a legutóbbi visszahúzás állapotával** dolgozik
