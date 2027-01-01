---
title: Kontinuita bankovníctva počas blackoutu
description: Udržte bankové služby v chode počas výpadkov prúdu vďaka zrkadleniu údajov medzi kontinentmi.
category: Use Cases
tags:
  - backup
  - migration
subcategory: resilience
order: 6
language: sk
sourceHash: "deb68d9e91d5ad5a"
---

> **Keď zhasnú svetlá, váš biznis beží ďalej.**

**Poznámka:** Toto je **príklad použitia**, ktorý ukazuje, ako môže Rediacc tento problém vyriešiť. Rediacc je startup a tieto scenáre predstavujú možné použitie, nie ukončené prípadové štúdie.

**Krízový scenár:** Rozsiahly blackout zasiahol 28. apríla 2025 Španielsko a Portugalsko. Predchádzal mu rýchly nárast napätia v španielskej sieti. Výpadok prúdu vyradil kritickú IT infraštruktúru a veľké banky a technologické firmy prišli o prístup k svojim systémom.

## Problém

Iberská elektrická sieť sa zrútila v katastrofálnej reťazi zlyhaní:

* **Napätie v sieti rástlo** rýchlo a nekontrolovane
* Elektrárne, väčšinou v Španielsku, sa **jedna po druhej odpájali**
* Španielsko a Portugalsko zostali **elektricky izolované** od európskej sústavy

**Dosah na firmy:**
* Dátové centrá po celom Španielsku **okamžite prišli o napájanie**
* Na viacerých miestach sa pre zlyhanie riadiacich systémov nespustili záložné generátory
* Bankové systémy prestali byť dostupné a v celej krajine sa nedali robiť transakcie

**Problémy IT infraštruktúry:**
* **Miestne záložné systémy** nepomohli, pretože stáli v tom istom zasiahnutom regióne
* **Núdzové postupy obnovy** záviseli od miestneho prístupu k fyzickým serverom
* **Plány kontinuity činnosti** nepočítali s celoštátnym výpadkom prúdu dlhším ako 4 hodiny

## Dosah krízy

Výpadok IT služieb viedol k tomu, že:
* **Finančné transakcie sa oneskorili** v celej krajine
* Kritické firemné údaje boli celé hodiny nedostupné
* Veľké platformy elektronického obchodu úplne prestali fungovať
* Systémy zákazníckej podpory zlyhávali vo viacerých odvetviach

## Riešenie s Rediacc

Takto by sa banka mohla pripraviť s druhou lokalitou na inom kontinente:

![Kontinuita bankovníctva počas blackoutu](/img/blackout-continuity.svg)

### 1. **Zrkadlenie údajov medzi kontinentmi**
* Kópie hlavných bankových databáz sa **podľa plánu** posielajú do dátových centier v Spojených štátoch
* Každá kópia je taká stará ako jej posledný beh. Neskoršie zmeny v nej nie sú

### 2. **Plynulý prechod prevádzky**
* Keď španielske servery stratia napájanie, tím **spustí kópie** na serveroch v USA a nasmeruje na ne doménu
* Zákazníci vnímajú prerušenie, kým sa kópie nespustia a doména sa neprepne

### 3. **Pokračovanie služieb na diaľku**
* Call centrá v nezasiahnutých krajinách by sa dostali k replikovaným systémom a mohli by ďalej pomáhať zákazníkom
* Mobilné bankové aplikácie by fungovali vďaka pripojeniu na náhradné dátové centrá

## Možný výsledok

**Kontinuita činnosti:**
* Banka s kópiou v inom regióne môže zákazníkov opäť obsluhovať, aj keď doma prúd ešte nejde

**Kontinuita služieb:**
* Mohla by ďalej spracúvať transakcie, zatiaľ čo inštitúcie bez druhého regiónu by nemohli

**Finančná ochrana:**
* Vyhla by sa stratám zo zlyhaných transakcií, ktoré rastú s každou hodinou výpadku platobného systému
* Zmeny po poslednej kópii zostávajú na španielskych serveroch, kým sa neobnoví napájanie
