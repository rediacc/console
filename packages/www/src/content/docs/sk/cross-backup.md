---
title: "Stratégia krížového zálohovania"
description: "Vaša záloha zlyhá vo chvíli, keď zlyhá jej stroj. Rediacc replikuje snímky na samostatný stroj, aby porucha jedného disku nevzala so sebou všetko."
category: Use Cases
tags:
  - backup
  - migration
subcategory: resilience
order: 5
language: sk
sourceHash: "f117f85c835ef55c"
---

> **Keď udrie katastrofa, prežijú vaše údaje? Majte kópiu na inom stroji.**

**Poznámka:** Toto je **príklad použitia**, ktorý ukazuje, ako môže Rediacc tento problém riešiť. Tieto scenáre sú možné uplatnenia, nie dokončené prípadové štúdie.

**Krízový scenár:** Telefonát zákazníka odhalí výpadok: **porucha disku**. Posledná záloha na vzdialenom zálohovacom serveri bola **3 týždne stará**. Údaje za celé týždne sú preč.

## Problém

Mať jedinú zálohu na tom istom stroji ako údaje, ktoré chráni, nie je stratégia. Jediná udalosť môže zničiť oboje:
* Zlyhania hardvéru
* Kybernetické útoky
* Fyzické katastrofy, ako je vojna, zemetrasenie, požiar a povodeň
* Chyba, ktorá vymaže celý stroj

**Hľadanie riešenia:**
* Padne rozhodnutie zálohovať 20 TB údajov na **vzdialený server**
* Úplná kópia tradičnými metódami však trvá **2 týždne** a zaplní pripojenie

## Dosah krízy

Po telefonáte zákazníka:
* Zistí sa, že **služby nefungujú**
* Odhalí sa **porucha disku**
* Pri kontrole vzdialeného zálohovacieho servera sa ukáže, že **posledná záloha vznikla pred 3 týždňami**

**Dôsledky:**
* Pokusy o ručnú obnovu disku **zlyhajú**
* Pre stratu údajov za 3 týždne **zákazníci rušia zmluvy**
* **Povesť** organizácie je **vážne poškodená**

## Riešenie s Rediacc

![Stratégia krížového zálohovania](/img/cross-backup.svg)

### 1. **Prvá záloha**
* Pri prvom prenose 20 TB údajov na vzdialený server to trvá 2 týždne

### 2. **Hodinové krížové zálohy**
* Kópia na druhom stroji sa každú hodinu **aktualizuje**, ale prenášajú sa **iba zmenené údaje**

### 3. **Príprava na scenáre katastrofy**
* Údaje sa dajú zálohovať dokonca aj na servery **na inom kontinente**
* Ak hlavný stroj zlyhá, na druhom stroji sa dá spustiť kópia z posledného hodinového behu

## Výsledok

**Úspora času:**
* Po prvom prenose každý beh posiela **iba zmenené údaje**, nie znova 20 TB
* Pri poruche sa môžu stratiť zmeny od posledného behu, teda **najviac za 1 hodinu**, ak behy končia načas

**Zníženie nákladov:**
* Každý hodinový beh využije iba takú šírku pásma, akú potrebujú jeho zmeny

**Kontinuita prevádzky:**
* Ak hlavný server zlyhá, kópia sa spustí na druhom serveri. Ako dlho to potrvá, závisí od aplikácie
