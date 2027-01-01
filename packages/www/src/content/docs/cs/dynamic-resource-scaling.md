---
title: Dynamické škálování zdrojů
description: Postavte si cloudovou architekturu s neomezenou flexibilitou pro trénování AI a proměnlivou zátěž.
category: Use Cases
tags:
  - storage
  - operations
subcategory: scaling
order: 1
language: cs
sourceHash: "ba3896538af7b133"
---

> **Je vaše cloudová architektura neohebná? Stavějte s neomezenou flexibilitou.**

**Poznámka:** Toto je **příklad použití**, který ukazuje, jak může Rediacc tento problém vyřešit. Rediacc je startup a tyto scénáře jsou možná použití, ne dokončené případové studie.

**Krizový scénář:** Doba trénování AI **se prodloužila 2 až 3krát** a způsobila zpoždění projektů. Vývojáři při čekání na zdroje výrazně ztráceli produktivitu, což ohrožovalo konkurenční výhodu organizace.

## Problém

Softwaroví vývojáři organizace narážejí na problémy s výkonem **vlastních (on-premise)** serverů používaných k **trénování modelů AI**:
* Během **pracovní doby** (08:00-17:00) dosahují požadavky na servery 99 % kapacity
* Trénování potřebuje velký výpočetní výkon a hardware na něj **nestačí**

**Hledání řešení:**
* Náklady na upgrade serverů **nejsou považovány za přijatelné**, protože se **využívají 6 až 7 hodin denně**
* Zvažuje se sice přesun do cloudu, ale překážkou jsou **náklady na přenos dat** a **potíže se synchronizací**

## Dopad krize

* Doba trénování AI **se prodlužuje 2 až 3krát**, projekty mají zpoždění
* Vývojáři při čekání na zdroje **ztrácejí produktivitu**
* Organizaci hrozí, že **postupně přijde o konkurenční výhodu**

## Řešení s Rediacc

Systémový inženýr Yüksel navrhne s Rediacc **hybridní model**:

![Hybridní škálování v cloudu](/img/hybrid-cloud-scaling.svg)

### 1. **Okamžitý přesun do cloudu**
* Během pracovní doby se služby z vlastního prostředí naklonují do cloudu **se všemi daty a konfiguracemi**

### 2. **Dynamické škálování**
* V cloudu se pronajme **tolik serverů, kolik trénování AI potřebuje**
* Výpočetní výkon roste s počtem pronajatých serverů

### 3. **Noční synchronizace**
* Na konci pracovního dne tým **stáhne cloudovou kopii zpět** do vlastního prostředí
* Vývojáři pracující v noci pokračují v práci s **aktuálními daty**

## Výsledek

**Úspora nákladů:**
* Cloudové servery se pronajímají **po hodinách**, jen když jsou potřeba
* Potřeba upgradovat vlastní servery **odpadla**

**Vyšší výkon:**
* Trénování běží na pronajatých serverech a už nečeká na vlastní servery
* Vývojáři už během pracovní doby nečekají na volný server

**Flexibilní práce:**
* Stažená kopie nahradí kopii on-premise, takže se pracuje vždy **jen na jedné straně**
* Noční směna pracuje se **stavem z posledního stažení**
