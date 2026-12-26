---
title: Dynamické škálovanie zdrojov
description: Postavte cloudovú architektúru s neobmedzenou flexibilitou pre trénovanie AI a premenlivé záťaže.
category: Use Cases
tags:
  - storage
  - operations
subcategory: scaling
order: 1
language: sk
sourceHash: "ba3896538af7b133"
---

> **Je vaša cloudová architektúra nepružná? Stavajte s neobmedzenou flexibilitou.**

**Poznámka:** Toto je **príklad použitia**, ktorý ukazuje, ako môže Rediacc tento problém vyriešiť. Rediacc je startup a tieto scenáre predstavujú možné použitie, nie ukončené prípadové štúdie.

**Krízový scenár:** Časy trénovania AI sa **predĺžili 2- až 3-násobne**, čo spôsobilo oneskorenie projektov. Inžinieri pri čakaní na zdroje výrazne strácali produktivitu, čo ohrozovalo konkurenčnú výhodu organizácie.

## Problém

Softvéroví inžinieri organizácie majú problémy s výkonom **vlastných** serverov, ktoré používajú na **trénovanie modelov AI**:
* Počas **pracovného času** (08:00 - 17:00) dosahujú požiadavky na server 99 % kapacity
* Trénovanie potrebuje veľa výpočtového výkonu a hardvér naň **nestačí**

**Hľadanie riešenia:**
* Náklady na modernizáciu servera sa **nepovažujú za primerané** vzhľadom na **6 až 7 hodín denného používania**
* Zvažuje sa migrácia do cloudu, ale prekážkou sú **náklady na prenos údajov** a **ťažkosti so synchronizáciou**

## Dosah krízy

* Časy trénovania AI sa **predlžujú 2- až 3-násobne**, projekty meškajú
* Inžinieri pri čakaní na zdroje **strácajú produktivitu**
* Organizácii hrozí, že **postupne stratí konkurenčnú výhodu**

## Riešenie s Rediacc

Systémový inžinier Yüksel navrhne s Rediacc **hybridný model**:

![Hybridné škálovanie v cloude](/img/hybrid-cloud-scaling.svg)

### 1. **Okamžitá migrácia do cloudu**
* Počas pracovného času sa služby z vlastných serverov naklonujú do cloudu **so všetkými údajmi a konfiguráciami**

### 2. **Dynamické škálovanie**
* V cloudovom prostredí sa prenajme **toľko serverov, koľko trénovanie AI potrebuje**
* Výpočtový výkon rastie s počtom prenajatých serverov

### 3. **Nočná synchronizácia**
* Na konci pracovného dňa tím **stiahne cloudovú kópiu späť** na vlastné servery
* Inžinieri pracujúci v noci pokračujú s **aktuálnymi údajmi**

## Výsledok

**Úspora nákladov:**
* Cloudové servery sa prenajímajú **po hodinách** a iba vtedy, keď sú potrebné
* Potreba modernizovať vlastné servery **odpadla**

**Vyšší výkon:**
* Trénovanie beží na prenajatých serveroch a už nečaká na vlastné
* Inžinieri už počas pracovného času nečakajú na voľný server

**Flexibilná práca:**
* Stiahnutá kópia nahrádza tú na vlastných serveroch, takže sa pracuje vždy **len na jednej strane**
* Nočná zmena pracuje so **stavom z posledného stiahnutia**
