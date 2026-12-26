---
title: "Obnova v čase"
description: "Obnovte údaje odstránené pred týždňami zo snímok repozitára, aj keď ich bežné zálohy už dávno prepísali."
category: Use Cases
tags:
  - backup
  - storage
subcategory: resilience
order: 2
language: sk
sourceHash: "e627d20115d988d3"
---

> **Keď iní prídu o údaje navždy, vy sa môžete vrátiť v čase.**

**Poznámka:** Toto je **príklad prípadu použitia**, ktorý ukazuje, ako Rediacc rieši takýto problém. Rediacc je startup. Sú to realistické scenáre, pre ktoré je produkt vytvorený, nie ukončené prípadové štúdie.

**Krízový scenár:** Nový kolega pred 3 týždňami **omylom odstránil** dôležité riadky z vašej ostrej databázy. Váš zálohovací systém uchováva iba 2 týždne histórie. Pri bežnom nastavení sú tie údaje preč.

## Problém

Mehmet spravuje databázu veľkej e-commerce platformy. Jedného rána sa zákazníci začnú sťažovať, že záznamy o minulých objednávkach už **nie sú viditeľné**. Preveruje to. Novoprijatý inžinier pred 3 týždňami **omylom odstránil** dôležité riadky z ostrej databázy, lebo sa **pripojil k ostrej databáze namiesto testovacieho prostredia**. Klasická chyba. Každý databázový správca ju buď sám urobil, alebo videl, ako ju robí nový kolega.

**Existujúci zálohovací systém:**
* Úplné zálohy sa robia raz týždenne
* **Prírastkové zálohy** sa zaznamenávajú denne

**Dilema:** k odstráneniu došlo **skôr, než vznikla najstaršia záloha, ktorá sa ešte uchováva**, takže stratené údaje nie sú v žiadnom súbore zálohy. Denné zálohy obsahujú **iba zmeny za posledné 2 týždne**, takže **odstránené riadky sa nedajú obnoviť**.

## Dopad krízy

Pre stratené údaje:
* Firma **nemôže vybaviť žiadosti** zákazníkov **o vrátenie platby**
* V platobnom systéme vznikajú nezrovnalosti
* Sťažnosti sa rýchlo šíria na sociálnych sieťach

**Výsledky:**
* Tím zákazníckej podpory je pod **silným tlakom**
* Povesť organizácie sa **rýchlo poškodzuje**
* Ručná obnova údajov vráti **iba časť údajov**

**Ďalšia komplikácia:**
* Aby organizácia znížila náklady na úložisko, uchováva **iba zálohy za posledné 2 týždne**
* Odstránené údaje nie sú v **nedávnych zálohách**

## Riešenie s Rediacc

Takýto stroj času si Mehmet postaví s Rediacc:

![Time Travel Recovery](/img/time-travel-recovery.svg)

### 1. **Snímky**
* Stratégia zálohovania vytvára snímku repozitára každú hodinu a pravidlá uchovávania držia snímky dlhšie ako 3 týždne
* Tieto snímky zachytávajú aj okamihy tesne pred odstránením údajov

### 2. **Návrat v čase**
* Mehmet vyberie čas tesne pred odstránením cez `rdc backup restore --at`
* Snímka spred 3 týždňov sa obnoví pod novým názvom, vedľa ostrej databázy. Ako dlho to trvá, závisí od jej veľkosti

### 3. **Úplná obnova**
* Obnovená kópia stále obsahuje odstránené riadky. Mehmet ich skopíruje späť do ostrej databázy
* Obnovenie nevráti tajomstvá uložené v Rediacc. Tie, ktoré kópia potrebuje, Mehmet znova nastaví cez `rdc repo secret set`

## Výsledok

* Odstránené riadky sú **späť v ostrej databáze**
* Ostrá databáza počas obnovenia **bežala ďalej**
* Každá hodinová snímka uložila **iba údaje, ktoré sa zmenili**
