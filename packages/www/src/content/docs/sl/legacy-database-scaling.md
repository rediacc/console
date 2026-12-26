---
title: Razširjanje starih podatkovnih zbirk
description: "Razširite stare podatkovne zbirke brez selitve, tako da podatke redno kopirate na druge strežnike in porazdelite bralne poizvedbe."
category: Use Cases
tags:
  - migration
  - forking
subcategory: scaling
order: 3
language: sl
sourceHash: "2655892f756dd63a"
---

> **Stara podatkovna zbirka vas zavira. Osvobodite se, ne da bi jo pokvarili.**

**Opomba:** To je **primer uporabe**, ki pokaže, kako lahko Rediacc reši to težavo. Rediacc je zagonsko podjetje, ti scenariji pa so možni načini uporabe in ne zaključene študije primerov.

**Krizni scenarij:** Čeprav so število strežnikov s Kubernetes povečali 10-krat, se je zmogljivost izboljšala le 2-krat. Stranke so se pritoževale nad počasnimi poizvedbami, stroški so rasli brez zadovoljivih rezultatov, ugled pa je bil ogrožen.

## Težava

Storitve organizacije v oblačnem okolju so se **težko odzivale**. Ekipa za programsko opremo je kot rešitev:
* izvedla **vodoravno razširjanje s Kubernetes** in **število strežnikov povečala 10-krat**
* ugotovila, da se je zmogljivost izboljšala **le 2-krat**

**Iskanje ozkega grla:**
* Ugotovili so, da je vir težave **stara podatkovna zbirka, ki je ni mogoče razširiti**
* Podatkovna zbirka ni mogla delovati porazdeljeno kot v sodobnih arhitekturah

**Dilema:**
* Selitev na sodobno podatkovno zbirko **bi lahko trajala leta** → zahtevala je prepisovanje kode, selitev podatkov in preizkušanje
* Strošek in izguba časa sta bila nesprejemljiva

## Vpliv krize

* Stranke se pritožujejo zaradi **počasnih poizvedb**
* Stroški strežnikov rastejo, **zmogljivost pa ni zadovoljiva**
* Na konkurenčnem trgu narašča tveganje **izgube ugleda**

## Rešitev z Rediacc

Sistemski inženir Yüksel uporabi funkcijo Rediacc za navzkrižno varnostno kopiranje:

![Razširjanje stare podatkovne zbirke](/img/legacy-scaling.svg)

### 1. **Redne kopije podatkov**
* Spremembe v stari podatkovni zbirki so se prenašale na druge strežnike **v intervalih 10-15 minut**
* Prenesejo se **samo spremenjeni podatki**, ne cela podatkovna zbirka

### 2. **Porazdelitev poizvedb**
* Bralne poizvedbe so bile **porazdeljene na več strojev**. V gruči jih porazdeli Rediacc. Na posameznih strežnikih jih mora tja pošiljati aplikacija
* Pisalne operacije so zaradi skladnosti ostale **v glavni podatkovni zbirki**

### 3. **Razširjanje z nizkimi stroški**
* Staro podatkovno zbirko so podprli z dodatnimi strežniki, **ne da bi jo spremenili**
* Nakup nove strojne opreme ni bil potreben → za nižje stroške so **oblačne strežnike najemali po urah**

## Rezultat

**Večja zmogljivost:**
* Bralne poizvedbe so porazdeljene na več strežnikov, zato jih mora glavna podatkovna zbirka obdelati manj
* Po potrebi je mogoče dodati več strežnikov za bralne poizvedbe

**Nadzor nad stroški:**
* Starega sistema ni bilo treba prepisati → **finančna sredstva so ostala ohranjena**

**Pridobljen čas:**
* Ne prepisovanje ne selitev na drugo podatkovno zbirko nista potrebna
* Kopije so stare do 15 minut. To ustreza poročilom in iskanju, ne pa poizvedbam, ki potrebujejo najnovejše podatke
