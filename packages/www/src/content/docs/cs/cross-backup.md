---
title: Strategie křížového zálohování
description: "Vaše záloha selže v okamžiku, kdy selže její stroj. Rediacc replikuje snímky na samostatný stroj, takže kvůli jediné poruše disku nepřijdete o všechno."
category: Use Cases
tags:
  - backup
  - migration
subcategory: resilience
order: 5
language: cs
sourceHash: "f117f85c835ef55c"
---

> **Když přijde katastrofa, přežijí vaše data? Mějte kopii na jiném stroji.**

**Poznámka:** Toto je **příklad použití**, který ukazuje, jak může Rediacc tento problém řešit. Uvedené scénáře jsou možná použití, ne dokončené případové studie.

**Krizový scénář:** Telefonát od zákazníka odhalí výpadek: **porucha disku**. Poslední záloha na vzdáleném záložním serveru byla **stará 3 týdny**. Data za celé týdny jsou pryč.

## Problém

Mít jedinou zálohu na stejném stroji jako data, která má chránit, není strategie. Obojí může zničit jediná událost:
* Poruchy hardwaru
* Kybernetické útoky
* Fyzické katastrofy, jako je válka, zemětřesení, požár nebo povodeň
* Chyba, která vymaže celý stroj

**Hledání řešení:**
* Padne rozhodnutí zálohovat 20 TB dat na **vzdálený server**
* Plná kopie tradičními metodami však trvá **2 týdny** a zaplní připojení

## Dopad krize

Po telefonátu od zákazníka:
* Zjistí se, že **služby nefungují**
* Odhalí se **porucha disku**
* Při kontrole vzdáleného záložního serveru vyjde najevo, že **poslední záloha vznikla před 3 týdny**

**Důsledky:**
* Pokusy o ruční obnovu disku **selžou**
* Kvůli ztrátě dat za 3 týdny **zákazníci ruší smlouvy**
* **Pověst organizace je vážně poškozena**

## Řešení s Rediacc

![Strategie křížového zálohování](/img/cross-backup.svg)

### 1. **První záloha**
* První přenos 20 TB dat na vzdálený server trvá 2 týdny

### 2. **Hodinové křížové zálohy**
* Kopie na druhém stroji se každou hodinu **aktualizuje**, ale přenášejí se **jen změněná data**

### 3. **Příprava na katastrofu**
* Data lze zálohovat i na servery **na jiném kontinentu**
* Pokud hlavní stroj havaruje, lze na druhém stroji spustit kopii z posledního hodinového běhu

## Výsledek

**Úspora času:**
* Po prvním přenosu posílá každý běh **jen změněná data**, ne znovu celých 20 TB
* Při poruše se mohou ztratit změny od posledního běhu, **nejvýše 1 hodina**, pokud běhy končí včas

**Snížení nákladů:**
* Každý hodinový běh využije jen takovou šířku pásma, jakou potřebují jeho změny

**Kontinuita provozu:**
* Pokud hlavní server havaruje, kopie se spustí na druhém serveru. Jak dlouho to trvá, závisí na aplikaci
