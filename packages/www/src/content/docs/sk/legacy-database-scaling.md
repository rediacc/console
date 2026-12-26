---
title: Škálovanie starších databáz
description: "Škálujte staršie databázy bez migrácie tak, že údaje pravidelne kopírujete na ďalšie servery a rozdeľujete dopyty na čítanie."
category: Use Cases
tags:
  - migration
  - forking
subcategory: scaling
order: 3
language: sk
sourceHash: "2655892f756dd63a"
---

> **Staršia databáza vás brzdí. Zbavte sa obmedzení a nič nepokazte.**

**Poznámka:** Toto je **príklad použitia**, ktorý ukazuje, ako môže Rediacc tento problém vyriešiť. Rediacc je startup a tieto scenáre predstavujú možné použitie, nie ukončené prípadové štúdie.

**Krízový scenár:** Hoci sa počet serverov v Kubernetes zvýšil 10-násobne, výkon sa zlepšil iba 2-násobne. Zákazníci sa sťažovali na pomalé dopyty, náklady rástli bez uspokojivých výsledkov a v hre bola povesť.

## Problém

Služby organizácie v cloudovom prostredí **nestíhali odpovedať**. Softvérový tím to riešil takto:
* Urobil **horizontálne škálovanie v Kubernetes** a **zvýšil počet serverov 10-násobne**
* Výkon sa zlepšil **iba 2-násobne**

**Odhalenie úzkeho hrdla:**
* Ukázalo sa, že zdrojom problému je **staršia databáza, ktorá sa nedá škálovať**
* Databáza nedokázala pracovať distribuovane ako moderné architektúry

**Dilema:**
* Migrácia na modernú databázu **mohla trvať roky** → Vyžadovala prepísanie kódu, migráciu údajov a testovanie
* Náklady a stratený čas boli neprijateľné

## Dosah krízy

* Zákazníci sa sťažujú na **pomalé dopyty**
* Náklady na servery rastú, ale **výkon neuspokojuje**
* Na konkurenčnom trhu rastie riziko **straty povesti**

## Riešenie s Rediacc

Systémový inžinier Yüksel používa funkciu krížového zálohovania v Rediacc:

![Škálovanie staršej databázy](/img/legacy-scaling.svg)

### 1. **Pravidelné kópie údajov**
* Zmeny v staršej databáze sa prenášali na ďalšie servery **v intervaloch 10 až 15 minút**
* Prenášajú sa **iba zmenené údaje**, nie celá databáza

### 2. **Rozdelenie dopytov**
* Dopyty na čítanie sa **rozdelili medzi viacero strojov**. V klastri ich rozdeľuje Rediacc. Na samostatných serveroch ich tam musí posielať aplikácia
* Zápisy zostali **v hlavnej databáze**, aby bola zachovaná konzistencia

### 3. **Škálovanie s nízkymi nákladmi**
* Staršia databáza sa podporila ďalšími servermi **bez toho, aby sa menila**
* Netreba kupovať nový hardvér → Kvôli nákladom sa **cloudové servery prenajali po hodinách**

## Výsledok

**Vyšší výkon:**
* Dopyty na čítanie sa rozdeľujú medzi viacero serverov, takže hlavná databáza ich vybavuje menej
* Podľa potreby sa dajú pridať ďalšie servery na čítanie

**Kontrola nákladov:**
* Starší systém nebolo treba prepísať → **Finančné zdroje zostali zachované**

**Úspora času:**
* Netreba nič prepisovať ani prechádzať na inú databázu
* Kópie sú staré najviac 15 minút. To sa hodí na reporty a vyhľadávanie, nie na dopyty, ktoré potrebujú najnovšie údaje
