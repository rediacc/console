---
title: Aktualizace bez rizika
description: Vyzkoušejte aktualizaci databáze bez rizika pomocí okamžitých forků, plánovaných záloh a povýšení.
category: Use Cases
tags:
  - forking
  - backup
subcategory: resilience
order: 4
language: cs
sourceHash: "723b6fe2c2aba9e6"
---

> **Vše otestujte. Nic neriskujte. Aktualizujte s jistotou.**

Krátká poznámka: Rediacc zatím nemá žádné produkční zákazníky. Toto je příklad použití, který ukazuje, jak architektura takový scénář v praxi zvládá, ne případová studie ze skutečného nasazení. Taková velikost vyžaduje objednávku Enterprise, která ji dovoluje: bez ní může mít aplikace nejvýše 1 TB.

**Krizový scénář:** Během aktualizace databáze nastala **neočekávaná chyba**, která znemožnila vrátit se ke staré verzi i pokračovat k nové. Zákazníci se nedostali do systémů a více než 5000 zaměstnanců nemohlo pracovat. Jedinou cestou bylo úplné obnovení systému, které stálo hodiny práce techniků, zatímco firma byla mimo provoz.

## Problém

Mehmet spravuje produkční databáze, jejichž výpadek si jeho tým nemůže dovolit. Dnes aktualizuje **100TB databázi PostgreSQL z verze 13 na 14**. Jeho plán:

1. **Vytvořit zálohu** → Zálohování však kvůli objemu dat trvá **několik dní**
2. **Provést aktualizaci o víkendu** → Oddělení jsou informována o odstávce v **sobotu 01:00-05:00**

## Dopad krize

* Během aktualizace nastane **neočekávaná chyba**
* Databázi **nelze vrátit na starou verzi ani převést na novou**
* Problém nedokážou vyřešit ani externí týmy podpory

**Dopady:**
* Zákazníci **se nedostanou do platebního a objednávkového systému**
* Zaměstnanci organizace (**více než 5000 lidí**) nemohou pracovat
* Začíná **ztráta reputace** a přibývá stížností

**Dočasné řešení:**
* Poslední záloha se nahraje na **nový server** → **Náklady na hardware se zdvojnásobí**
* Data ze čtvrtka a pátku jsou **jen v ostrém prostředí**, takže dochází ke ztrátě dat
* Vzniknou **dvě databáze s různými verzemi** → Přibývá nekonzistencí

## Řešení s Rediacc

S Rediacc se mění toto:

![Aktualizace bez rizika](/img/risk-free-upgrades.svg)

### 1. **Okamžité klonování**
* **Klon 100TB databáze vznikne během několika sekund**
* Zkušební aktualizace probíhá, **aniž by ovlivnila ostrý systém**

### 2. **Plánované zálohy**
* Hodinová [strategie zálohování](/cs/docs/backup-restore-schedules) uchovává bod obnovy pro každou hodinu a každý běh nahraje jen změněné buňky
* Neúspěšný krok zkoušky se zopakuje na čerstvém forku; zálohy jsou body obnovy pro ostrý systém, ne záznam o tom, který krok selhal

### 3. **Povýšení**
* Pokud aktualizace na forku selže, **ostré prostředí to neovlivní**
* Pokud uspěje, `rdc repo promote` dosadí data forku pod identitu ostrého repozitáře a stará data ponechá jako záložní fork, takže povýšením tohoto forku se změna vrátí
* Povýšení při výměně zastaví oba repozitáře a zápisy, které ostrý systém provedl po vytvoření forku, v povýšených datech nejsou, pokud aktualizaci nezopakujete na ostrém repozitáři nebo nejdřív nezmrazíte zápisy (`rdc repo freeze`)

## Výsledek

**Úspora času a nákladů:**
* Úplná kopie pro zkoušku vznikla **za pár sekund místo vícedenního zálohování**; první záloha 100 TB stále trvá tak dlouho jako nahrávání

**Aktualizace bez rizika:**
* Chyby se nejdřív projevily na forku, **dřív než se cokoli dotklo ostrého systému**

**Krátká plánovaná odstávka:**
* Jediným výpadkem je zastavení a výměna při povýšení, místo víkendového okna
