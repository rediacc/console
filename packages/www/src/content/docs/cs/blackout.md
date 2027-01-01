---
title: Nepřetržitý provoz banky během blackoutu
description: Udržte bankovní provoz při výpadcích proudu díky zrcadlení dat mezi kontinenty.
category: Use Cases
tags:
  - backup
  - migration
subcategory: resilience
order: 6
language: cs
sourceHash: "deb68d9e91d5ad5a"
---

> **Když zhasnou světla, vaše firma běží dál.**

**Poznámka:** Toto je **příklad použití**, který ukazuje, jak může Rediacc tento problém řešit. Rediacc je startup a tyto scénáře jsou možná použití, ne dokončené případové studie.

**Krizový scénář:** Rozsáhlý blackout zasáhl 28. dubna 2025 Španělsko a Portugalsko poté, co ve španělské síti prudce vzrostlo napětí. Výpadek proudu vyřadil kritickou IT infrastrukturu a velké banky a technologické firmy přišly o přístup ke svým systémům.

## Problém

Iberská elektrická síť čelila katastrofické řetězové poruše:

* **Napětí v síti vzrostlo** rychle a vymklo se kontrole
* Elektrárny, většinou ve Španělsku, se **odpojovaly jedna po druhé**
* Španělsko a Portugalsko se ocitly **elektricky izolované** od evropské sítě

**Dopad na firmy:**
* Datová centra po celém Španělsku **okamžitě přišla o napájení**
* Záložní generátory se na několika místech kvůli selhání řídicích systémů nespustily
* Bankovní systémy přestaly fungovat a transakce po celé zemi se zastavily

**Potíže s IT infrastrukturou:**
* **Místní záložní systémy** nepomohly, protože stály ve stejné zasažené oblasti
* **Nouzové postupy obnovy** počítaly s místním přístupem k fyzickým serverům
* **Plány kontinuity provozu** nepočítaly s celostátním výpadkem proudu delším než 4 hodiny

## Dopad krize

Narušení IT služeb vedlo k tomu, že:
* **Finanční transakce se zpozdily** v celé zemi
* Kritická firemní data byla hodiny nedostupná
* Velké e-shopové platformy byly zcela mimo provoz
* Systémy zákaznické podpory selhaly v řadě odvětví

## Řešení s Rediacc

Takto by se banka mohla připravit s druhou lokalitou na jiném kontinentu:

![Nepřetržitý provoz banky během blackoutu](/img/blackout-continuity.svg)

### 1. **Zrcadlení dat mezi kontinenty**
* Kopie hlavních bankovních databází se **podle plánu** posílají do datových center ve Spojených státech
* Každá kopie je tak stará jako její poslední běh. Pozdější změny v ní nejsou

### 2. **Plynulé přepnutí provozu**
* Když španělské servery ztratí napájení, tým **spustí kopie** na amerických serverech a nasměruje na ně doménu
* Zákazníci pocítí přerušení, dokud kopie nezačnou běžet a doména se nepřepne

### 3. **Pokračování služeb na dálku**
* Call centra v nezasažených zemích by se mohla připojit k replikovaným systémům a dál pomáhat zákazníkům
* Mobilní bankovní aplikace by díky připojení k náhradním datovým centrům dál fungovaly

## Možný výsledek

**Kontinuita provozu:**
* Banka s kopií v jiné oblasti může znovu obsluhovat zákazníky, i když místní proud ještě nejde

**Kontinuita služeb:**
* Mohla by dál zpracovávat transakce, zatímco instituce bez druhé oblasti by to nedokázaly

**Finanční ochrana:**
* Vyhnula by se ztrátám z neprovedených transakcí, které narůstají s každou hodinou, kdy platební systém stojí
* Změny provedené po poslední kopii zůstávají na španělských serverech, dokud se proud neobnoví

