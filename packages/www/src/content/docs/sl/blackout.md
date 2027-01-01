---
title: Neprekinjeno bančno poslovanje med izpadom elektrike
description: Ohranite bančno poslovanje med izpadi elektrike z zrcaljenjem podatkov med celinami.
category: Use Cases
tags:
  - backup
  - migration
subcategory: resilience
order: 6
language: sl
sourceHash: "deb68d9e91d5ad5a"
---

> **Ko ugasnejo luči, vaše podjetje dela naprej.**

**Opomba:** To je **primer uporabe**, ki pokaže, kako lahko Rediacc reši to težavo. Rediacc je zagonsko podjetje, ti scenariji pa so možni načini uporabe in ne zaključene študije primerov.

**Krizni scenarij:** 28. aprila 2025 je po hitrem dvigu napetosti v španskem omrežju obsežen izpad elektrike prizadel Španijo in Portugalsko. Izpad je ustavil kritično informacijsko infrastrukturo, zato so velike banke in tehnološka podjetja izgubili dostop do svojih sistemov.

## Težava

V iberskem elektroenergetskem omrežju je prišlo do katastrofalne verige odpovedi:

* **Napetost v omrežju je naraščala** hitro in brez nadzora
* Elektrarne, večinoma v Španiji, so se **izklapljale druga za drugo**
* Španija in Portugalska sta bili **električno ločeni** od evropskega omrežja

**Vpliv na podjetja:**
* Podatkovni centri po vsej Španiji so **takoj ostali brez elektrike**
* Rezervni agregati se na več lokacijah niso zagnali zaradi odpovedi krmilnih sistemov
* Bančni sistemi so prenehali delovati, zato transakcije po državi niso bile mogoče

**Izzivi informacijske infrastrukture:**
* **Lokalni rezervni sistemi** niso pomagali, saj so bili v isti prizadeti regiji
* **Postopki za nujno obnovitev** so temeljili na lokalnem dostopu do fizičnih strežnikov
* **Načrti neprekinjenega poslovanja** niso predvideli vsedržavnega izpada elektrike, daljšega od 4 ur

## Vpliv krize

Posledice motnje informacijskih storitev:
* **Finančne transakcije po državi so zamujale**
* Kritični poslovni podatki so bili več ur nedosegljivi
* Velike platforme za spletno trgovino sploh niso delovale
* Sistemi za podporo strankam so odpovedali v več panogah

## Rešitev z Rediacc

Takole bi se lahko banka pripravila z drugo lokacijo na drugi celini:

![Neprekinjeno bančno poslovanje med izpadom elektrike](/img/blackout-continuity.svg)

### 1. **Zrcaljenje podatkov med celinami**
* Kopije osrednjih bančnih podatkovnih zbirk gredo **po urniku** v podatkovne centre v Združenih državah
* Vsaka kopija je tako stara kot njen zadnji zagon. Poznejših sprememb v njej ni

### 2. **Gladek prehod delovanja**
* Ko španski strežniki ostanejo brez elektrike, ekipa **zažene kopije** na strežnikih v ZDA in nanje usmeri domeno
* Stranke opazijo prekinitev, dokler se kopije ne zaženejo in domena ne preklopi

### 3. **Nadaljevanje storitev na daljavo**
* Klicni centri v neprizadetih državah bi lahko dosegli podvojene sisteme in še naprej pomagali strankam
* Mobilne bančne aplikacije bi delovale naprej s povezavo na nadomestne podatkovne centre

## Možen izid

**Neprekinjeno poslovanje:**
* Banka s kopijo v drugi regiji lahko znova streže strankam, medtem ko v domačem kraju elektrike še ni

**Neprekinjene storitve:**
* Lahko bi še naprej obdelovala transakcije, medtem ko ustanove brez druge regije tega ne bi mogle

**Finančna zaščita:**
* Izognila bi se izgubam zaradi neuspelih transakcij, ki nastajajo vsako uro, ko plačilni sistem ne deluje
* Spremembe po zadnji kopiji ostanejo na španskih strežnikih, dokler se elektrika ne vrne
