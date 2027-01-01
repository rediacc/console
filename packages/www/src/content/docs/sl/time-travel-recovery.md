---
title: Obnovitev s potovanjem v času
description: "Obnovite pred tedni izbrisane podatke iz posnetkov stanja repozitorija, tudi ko jih v običajnih varnostnih kopijah ni več."
category: Use Cases
tags:
  - backup
  - storage
subcategory: resilience
order: 2
language: sl
sourceHash: "e627d20115d988d3"
---

> **Ko drugi podatke izgubijo za vedno, se lahko vi vrnete v preteklost.**

**Opomba:** To je **primer uporabe**, ki prikazuje, kako Rediacc obravnava tovrstno težavo. Rediacc je zagonsko podjetje. To so realistični scenariji, za katere je izdelek zasnovan, ne pa zaključene študije primerov.

**Krizni scenarij:** Novi sodelavec je pred 3 tedni **po nesreči izbrisal** pomembne vrstice iz vaše produkcijske podatkovne zbirke. Vaš sistem varnostnega kopiranja hrani le 2 tedna zgodovine. Pri običajni postavitvi so ti podatki izgubljeni.

## Težava

Mehmet upravlja podatkovno zbirko velike platforme za spletno trgovino. Nekega jutra se začnejo stranke pritoževati, da zapisi o preteklih naročilih **niso več vidni**. Razišče. Na novo zaposleni inženir je pred 3 tedni **po nesreči izbrisal** pomembne vrstice iz produkcijske zbirke, ker se je **povezal s produkcijsko zbirko namesto s testnim okoljem**. Klasična napaka. Vsak skrbnik podatkovnih zbirk jo je naredil sam ali videl, kako jo naredi novi sodelavec.

**Obstoječi sistem varnostnega kopiranja:**
* Polne varnostne kopije nastanejo enkrat na teden
* **Prirastne varnostne kopije** se beležijo vsak dan

**Zagata:** brisanje se je zgodilo **pred najstarejšo varnostno kopijo, ki se še hrani**, zato izgubljenih podatkov ni v nobeni datoteki varnostne kopije. Dnevne varnostne kopije vsebujejo **samo spremembe zadnjih 2 tednov**, zato **izbrisanih vrstic ni mogoče obnoviti**.

## Vpliv krize

Zaradi izgubljenih podatkov:
* Podjetje **ne more obdelati zahtev strank za vračilo plačila**
* V plačilnem sistemu nastajajo neskladja
* Pritožbe se hitro širijo po družbenih omrežjih

**Posledice:**
* Ekipa za podporo strankam je pod **hudim pritiskom**
* Ugled organizacije **hitro pada**
* Ročna obnovitev vrne **samo del podatkov**

**Dodaten izziv:**
* Da zmanjša stroške shrambe, organizacija hrani **samo varnostne kopije zadnjih 2 tednov**
* Izbrisanih podatkov v **nedavnih varnostnih kopijah** ni

## Rešitev z Rediacc

Takšen časovni stroj Mehmet postavi z Rediacc:

![Obnovitev s potovanjem v času](/img/time-travel-recovery.svg)

### 1. **Posnetki stanja**
* Strategija varnostnega kopiranja vsako uro naredi posnetek stanja repozitorija, pravila hrambe pa posnetke hranijo dlje kot 3 tedne
* Ti posnetki zajemajo tudi trenutke tik pred izbrisom podatkov

### 2. **Vrnitev v preteklost**
* Mehmet z `rdc backup restore --at` izbere čas tik pred izbrisom
* Posnetek izpred 3 tednov se obnovi pod novim imenom, ob produkcijski zbirki. Koliko časa to traja, je odvisno od velikosti

### 3. **Popolna obnovitev**
* Obnovljena kopija še vedno vsebuje izbrisane vrstice. Mehmet jih prekopira nazaj v produkcijsko zbirko
* Obnovitev ne vrne skrivnosti, shranjenih v Rediacc. Mehmet tiste, ki jih kopija potrebuje, znova nastavi z `rdc repo secret set`

## Rezultat

* Izbrisane vrstice so **spet v produkcijski podatkovni zbirki**
* Produkcijska zbirka je med obnovitvijo **delovala naprej**
* Vsak urni posnetek je shranil **samo podatke, ki so se spremenili**
