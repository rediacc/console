---
title: Aktualizácie bez rizika
description: Otestujte aktualizácie databáz bez rizika pomocou okamžitých forkov, plánovaných záloh a povýšenia forku.
category: Use Cases
tags:
  - forking
  - backup
subcategory: resilience
order: 4
language: sk
sourceHash: "723b6fe2c2aba9e6"
---

> **Otestujte všetko. Neriskujte nič. Aktualizujte s istotou.**

Krátka poznámka: Rediacc zatiaľ nemá žiadnych produkčných zákazníkov. Toto je príklad použitia, ktorý ukazuje, ako si s týmto scenárom v praxi poradí architektúra, nie prípadová štúdia zo skutočného nasadenia. Takáto veľkosť vyžaduje objednávku Enterprise, ktorá ju povoľuje: bez nej môže mať aplikácia najviac 1 TB.

**Krízový scenár:** Počas aktualizácie databázy sa vyskytla **neočakávaná chyba**, ktorá znemožnila návrat na starú verziu aj prechod na novú. Zákazníci sa nevedeli dostať do systémov a viac než 5000 zamestnancov nemohlo pracovať. Jediným východiskom bola úplná obnova systému: hodiny práce inžinierov, počas ktorých firma stála.

## Problém

Mehmet spravuje produkčné databázy, ktoré si jeho tím nemôže dovoliť odstaviť. Dnes aktualizuje **100 TB databázu PostgreSQL z verzie 13 na 14**. Jeho plán:

1. **Vytvoriť zálohu** → zálohovanie však pre objem údajov trvá **niekoľko dní**
2. **Vykonať aktualizáciu cez víkend** → oddelenia dostanú oznámenie o odstávke v **sobotu od 01:00 do 05:00**

## Dosah krízy

* Počas aktualizácie nastane **neočakávaná chyba**
* Databáza sa **nedokáže vrátiť na starú verziu ani prejsť na novú**
* Problém nevyriešia ani externé tímy podpory

**Dosah:**
* Zákazníci sa **nedostanú do platobných a objednávkových systémov**
* Zamestnanci organizácie (**viac než 5000 ľudí**) nemôžu pracovať
* Začína sa **strata povesti** a pribúdajú sťažnosti

**Dočasné riešenie:**
* Posledná záloha sa nahrá na **nový server** → **náklady na hardvér sa zdvojnásobia**
* Údaje zo štvrtka a piatka sú **iba v ostrom prostredí**, takže dôjde k strate údajov
* Vzniknú **dve databázy s rôznymi verziami** → nezrovnalostí pribúda

## Riešenie s Rediacc

Toto sa s Rediacc zmení:

![Aktualizácie bez rizika](/img/risk-free-upgrades.svg)

### 1. **Okamžité klonovanie**
* **Klon 100 TB databázy vznikne za niekoľko sekúnd**
* Testy aktualizácie prebiehajú **bez vplyvu na ostrý systém**

### 2. **Plánované zálohy**
* Hodinová [stratégia zálohovania](/sk/docs/backup-restore-schedules) uchováva bod obnovy pre každú hodinu a každý beh nahrá iba zmenené bunky
* Neúspešný krok v nácviku sa zopakuje z nového forku. Zálohy sú bodmi obnovy pre ostrý systém, nie záznamom o tom, ktorý krok zlyhal

### 3. **Povýšenie**
* Ak aktualizácia na forku zlyhá, **ostrého prostredia sa to nedotkne**
* Ak uspeje, `rdc repo promote` vloží údaje forku pod identitu ostrého repozitára a staré údaje ponechá ako záložný fork, takže povýšenie tohto forku zmenu vráti
* Povýšenie počas výmeny zastaví oba repozitáre a zápisy, ktoré ostrý systém prijal po vytvorení forku, sa v povýšených údajoch nenachádzajú, pokiaľ sa aktualizácia nezopakuje na ostrom repozitári alebo sa zápisy najprv nezmrazia (`rdc repo freeze`)

## Výsledok

**Úspora času a nákladov:**
* Úplná kópia na nácvik vznikla za **sekundy namiesto viacdňového zálohovania**. Prvá záloha 100 TB stále trvá tak dlho, ako trvá nahrávanie

**Aktualizácia bez rizika:**
* Chyby sa našli najprv na forku, **skôr než sa niekto dotkol ostrého systému**

**Krátka plánovaná odstávka:**
* Jedinou odstávkou je zastavenie a výmena pri povýšení namiesto víkendového okna
