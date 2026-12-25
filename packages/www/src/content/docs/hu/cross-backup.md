---
title: "Keresztmentési stratégia"
description: "A mentés abban a pillanatban elvész, amikor a gépe is. A Rediacc a pillanatképeket egy külön gépre replikálja, hogy egyetlen lemezhiba ne vigyen el mindent."
category: Use Cases
tags:
  - backup
  - migration
subcategory: resilience
order: 5
language: hu
sourceHash: "f117f85c835ef55c"
---

> **Ha beüt a katasztrófa, megmaradnak az adatai? Tartson másolatot egy másik gépen.**

**Megjegyzés:** Ez egy **használati példa**, amely azt mutatja be, hogyan kezelheti a Rediacc ezt a problémát. A forgatókönyvek lehetséges alkalmazások, nem lezárt esettanulmányok.

**Válsághelyzet:** Egy ügyfél hívásából derül ki a leállás: **lemezhiba**. A távoli mentési kiszolgálón a legutóbbi mentés **3 hetes**. Hetek adatai vesztek el.

## A probléma

Ha az egyetlen mentés ugyanazon a gépen van, mint a védett adat, az nem stratégia. Egyetlen esemény mindkettőt megsemmisítheti:
* Hardverhibák
* Kibertámadások
* Fizikai katasztrófák, például háború, földrengés, tűz, árvíz
* Egy hiba, amely a teljes gépet törli

**Megoldást keresnek:**
* Döntés születik arról, hogy 20 TB adatot mentenek **egy távoli kiszolgálóra**
* A hagyományos módszerekkel azonban egy teljes másolat **2 hétig** tart, és lefoglalja a kapcsolatot

## A válság hatása

Egy ügyfél hívása után:
* Kiderül, hogy **a szolgáltatások nem működnek**
* **Lemezhibát** észlelnek
* A távoli mentési kiszolgáló ellenőrzésekor kiderül, hogy **a legutóbbi mentés 3 héttel ezelőtt készült**

**Eredmény:**
* A lemez kézi helyreállítására tett kísérletek **kudarcot vallanak**
* A 3 hétnyi adatvesztés miatt **ügyfélszerződések szűnnek meg**
* A szervezet **hírneve súlyosan sérül**

## A Rediacc megoldása

![Keresztmentési stratégia](/img/cross-backup.svg)

### 1. **Első mentés**
* Amikor a 20 TB adat először kerül át egy távoli kiszolgálóra, az 2 hétig tart

### 2. **Óránkénti keresztmentések**
* A másik gépen lévő másolat óránként **naprakész** lesz, de **csak a megváltozott adat** megy át a hálózaton

### 3. **Felkészülés katasztrófahelyzetekre**
* Az adat akár **más kontinensen** lévő kiszolgálókra is menthető
* Ha a fő gép leáll, a legutóbbi óránkénti futás másolata elindítható a másik gépen

## Eredmény

**Időmegtakarítás:**
* Az első átvitel után minden futás **csak a megváltozott adatot** küldi el, nem újra a 20 TB-ot
* Hiba esetén a legutóbbi futás óta történt változások elveszhetnek, **legfeljebb 1 órányi**, ha a futások időben befejeződnek

**Költségcsökkentés:**
* Minden óránkénti futás csak annyi sávszélességet használ, amennyit a változások igényelnek

**Üzletmenet-folytonosság:**
* Ha a fő kiszolgáló leáll, a másolat a második kiszolgálón indul el. Ennek időigénye az alkalmazástól függ
