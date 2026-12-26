---
title: "Zálohy, ktoré kopírujú iba zmeny"
description: "Zálohujte veľkú databázu každý deň a ukladajte iba údaje, ktoré sa zmenili od posledného spustenia."
category: Use Cases
tags:
  - backup
  - storage
subcategory: resilience
order: 7
language: sk
sourceHash: "c81d9aebd85c1470"
---

> **Zálohujte každý deň, kopírujte iba to, čo sa zmenilo.**

**Poznámka:** Toto je **príklad použitia**, ktorý ukazuje, ako Rediacc zálohuje veľkú databázu. Sme startup, ktorý zatiaľ nemá platiacich zákazníkov, preto príklad berte ako scenár, pre ktorý sme produkt navrhli, nie ako hotovú prípadovú štúdiu. Takáto veľkosť vyžaduje objednávku Enterprise, ktorá ju povoľuje: bez nej môže mať aplikácia najviac 1 TB.

## Problém

Mehmet vedie DevOps vo firme s elektronickým obchodom. Tím každý deň vytvára **plnú kópiu** svojej 10 TB databázy.

**Kde starý postup zlyháva:**
* Každá plná kópia znova číta, posiela a ukladá **všetkých 10 TB**
* Úložisko sa zapĺňa, hoci sa medzi jednotlivými dňami mení len málo
* Kopírovanie trvá hodiny a zasahuje do pracovného času

## Dopad krízy

* Náklady na úložisko sa stali pre rozpočet IT **neudržateľnými**
* Zálohovacie okná presahovali dostupný čas na údržbu
* Počas zálohovania klesal výkon systému
* Neúplné zálohy zvyšovali riziko straty údajov

## Riešenie Rediacc

Mehmet našiel Rediacc. S ním:

![Schéma zálohovania](/img/backup-optimization.svg)

### Inteligentná technológia zálohovania
* Každá záloha sa dá obnoviť ako **úplná záloha**, ale fyzicky sa ukladajú iba **zmenené údaje**
* Ak sa napríklad v 10 TB databáze denne zmení **v priemere 100 GB**, systém **zaznamená iba týchto 100 GB**
* Každá snímka sa **obnovuje priamo**, bez reťazca prírastkov. Tajomstvá uložené v Rediacc sa s ňou neobnovia a nastavia sa znova príkazom `rdc repo secret set`

### Hlavné výhody

**1. Úspora nákladov**
* Pri **100 GB** denných zmien pridá mesiac denných záloh k prvým 10 TB **približne 3 TB** namiesto **300 TB** denných plných kópií

**2. Funguje s akoukoľvek technológiou**
* Rediacc zálohuje celý disk repozitára, takže funguje s každou databázou, ktorá v ňom beží, napríklad **MySQL, PostgreSQL, MongoDB** alebo SQL Server
* Nepotrebujete **osobitné znalosti** pre rôzne systémy

**3. Rýchlejšie cykly, menej hardvéru**
* Ďalšie zálohy nahrávajú iba zmeny, takže trvajú kratšie než prvá
* V tomto príklade každá ďalšia záloha kopíruje o **99 % menej údajov** než plná kópia (100 GB namiesto 10 TB)

## Výsledok

S Rediacc tím:
* V tomto príklade ukladá po mesiaci **približne 13 TB** namiesto 300 TB
* Zjednotil postupy zálohovania a obnovenia
* Pokryl všetky svoje potreby **jediným riešením** pre rôzne databázové systémy
