---
title: "Varnostne kopije, ki kopirajo samo spremembe"
description: "Vsak dan varnostno kopirajte veliko podatkovno zbirko in shranite samo podatke, ki so se spremenili od zadnjega zagona."
category: Use Cases
tags:
  - backup
  - storage
subcategory: resilience
order: 7
language: sl
sourceHash: "c81d9aebd85c1470"
---

> **Varnostno kopirajte vsak dan, kopirajte samo spremembe.**

**Opomba:** To je **primer uporabe**, ki pokaže, kako Rediacc varnostno kopira veliko podatkovno zbirko. Smo zagonsko podjetje in še nimamo plačujočih strank, zato ta primer obravnavajte kot scenarij, za katerega smo izdelek zasnovali, ne kot zaključeno študijo primera. Takšna velikost zahteva naročilo Enterprise, ki jo dovoljuje: brez njega lahko aplikacija obsega največ 1 TB.

## Težava

Mehmet vodi DevOps v podjetju za spletno trgovino. Ekipa vsak dan naredi **popolno kopijo** svoje 10-TB podatkovne zbirke.

**Kje stari pristop odpove:**
* Vsaka popolna kopija znova prebere, pošlje in shrani **vseh 10 TB**
* Shramba se polni, čeprav se iz dneva v dan spremeni le malo
* Kopiranje traja ure in sega v delovni čas

## Posledice krize

* Stroški shrambe so postali za proračun IT **nevzdržni**
* Okna za varnostno kopiranje so presegla razpoložljivi čas za vzdrževanje
* Med varnostnim kopiranjem se je zmogljivost sistema poslabšala
* Zaradi nepopolnih varnostnih kopij se je povečalo tveganje izgube podatkov

## Rešitev Rediacc

Mehmet je našel Rediacc. Z njim:

![Diagram varnostnega kopiranja](/img/backup-optimization.svg)

### Pametna tehnologija varnostnega kopiranja
* Vsako varnostno kopijo je mogoče obnoviti kot **popolno varnostno kopijo**, fizično pa se shranijo samo **spremenjeni podatki**
* Če je na primer v 10-TB podatkovni zbirki **povprečno 100 GB sprememb na dan**, sistem **zabeleži samo teh 100 GB**
* Vsak posnetek stanja **se obnovi neposredno**, brez verige prirastkov. Skrivnosti, shranjene v Rediacc, se z njim ne vrnejo in jih nastavite znova z `rdc repo secret set`

### Glavne prednosti

**1. Prihranek stroškov**
* Pri **100 GB** sprememb na dan mesec dnevnih varnostnih kopij doda **približno 3 TB** k prvim 10 TB, namesto **300 TB** dnevnih popolnih kopij

**2. Deluje s katero koli tehnologijo**
* Rediacc varnostno kopira celoten disk repozitorija, zato deluje z vsako podatkovno zbirko, ki teče v njem, na primer **MySQL, PostgreSQL, MongoDB** ali SQL Server
* Za različne sisteme ni potrebno **ločeno znanje**

**3. Hitrejši cikli, manj strojne opreme**
* Poznejše varnostne kopije naložijo samo spremembe, zato trajajo manj časa kot prva
* V tem primeru vsaka poznejša varnostna kopija kopira **99 % manj podatkov** kot popolna kopija (100 GB namesto 10 TB)

## Rezultat

Z Rediacc ekipa:
* Po mesecu dni v tem primeru hrani **približno 13 TB** namesto 300 TB
* Je poenotila postopke varnostnega kopiranja in obnovitve
* Vse potrebe različnih sistemov podatkovnih zbirk pokriva z **eno rešitvijo**
