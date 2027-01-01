---
title: "Biztonsági mentések, amelyek csak a változást másolják"
description: "Készítsen naponta biztonsági mentést egy nagy adatbázisról, és csak az utolsó futás óta megváltozott adatokat tárolja."
category: Use Cases
tags:
  - backup
  - storage
subcategory: resilience
order: 7
language: hu
sourceHash: "c81d9aebd85c1470"
---

> **Készítsen mentést minden nap, és csak a változást másolja.**

**Megjegyzés:** Ez egy **példa**, amely megmutatja, hogyan készít a Rediacc biztonsági mentést egy nagy adatbázisról. Startup vagyunk, még nincs fizető ügyfelünk, ezért tekintse ezt olyan forgatókönyvnek, amelyre a terméket terveztük, nem kész esettanulmánynak. Ekkora mérethez olyan Enterprise megrendelés kell, amely ezt megengedi: enélkül egy alkalmazás legfeljebb 1 TB lehet.

## A probléma

Mehmet egy e-kereskedelmi vállalatnál felel a DevOps-ért. A csapat minden nap **teljes másolatot** készít a 10 TB-os adatbázisáról.

**Ahol a régi módszer csődöt mond:**
* Minden teljes másolat **mind a 10 TB-ot újra** beolvassa, elküldi és eltárolja
* A tárhely megtelik, pedig egyik napról a másikra kevés változik
* A másolás órákig tart, és belecsúszik a munkaidőbe

## A válság hatása

* A tárolási költségek **fenntarthatatlanná** váltak az IT-költségvetés számára
* A mentési időablakok túllépték a rendelkezésre álló karbantartási időt
* A mentési műveletek alatt romlott a rendszer teljesítménye
* A hiányos mentések miatt nőtt az adatvesztés kockázata

## A Rediacc megoldása

Mehmet rátalált a Rediaccra. Ezzel:

![A biztonsági mentés ábrája](/img/backup-optimization.svg)

### Okos mentési technológia
* Minden mentés úgy állítható vissza, mint egy **teljes mentés**, de fizikailag csak a **megváltozott adatok** tárolódnak
* Ha például egy 10 TB-os adatbázisban az **átlagos napi változás 100 GB**, a rendszer **csak ezt a 100 GB-ot rögzíti**
* Minden pillanatkép **közvetlenül visszaállítható**, növekmények láncolata nélkül. A Rediaccban tárolt titkokat ez nem állítja vissza, azokat az `rdc repo secret set` paranccsal kell újra beállítani

### Fő előnyök

**1. Költségmegtakarítás**
* Napi **100 GB** változás mellett egy hónap napi mentése **körülbelül 3 TB-ot** ad az első 10 TB-hoz, a naponta készített teljes másolatok **300 TB-ja** helyett

**2. Bármilyen technológiai környezettel működik**
* A Rediacc az adattár teljes lemezét menti, ezért bármilyen ott futó adatbázissal működik, például **MySQL, PostgreSQL, MongoDB** vagy SQL Server esetén
* Nincs szükség **külön szakértelemre** a különböző rendszerekhez

**3. Gyorsabb ciklusok, kevesebb hardver**
* A későbbi mentések csak a változást töltik fel, ezért rövidebb ideig tartanak, mint az első
* Ebben a példában minden későbbi mentés **99%-kal kevesebb adatot** másol, mint egy teljes másolat (10 TB helyett 100 GB-ot)

## Eredmény

A Rediaccal a csapat:
* Ebben a példában egy hónap után **körülbelül 13 TB-ot** tárol 300 TB helyett
* Egységesítette a mentési és visszaállítási folyamatokat
* **Egyetlen megoldással** minden igényét lefedte a különböző adatbázisrendszereknél
