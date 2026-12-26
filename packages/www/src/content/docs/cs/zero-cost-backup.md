---
title: "Zálohy, které kopírují jen změny"
description: "Zálohujte velkou databázi každý den a ukládejte jen data, která se od posledního spuštění změnila."
category: Use Cases
tags:
  - backup
  - storage
subcategory: resilience
order: 7
language: cs
sourceHash: "c81d9aebd85c1470"
---

> **Zálohujte každý den, kopírujte jen to, co se změnilo.**

**Poznámka:** Toto je **příklad použití**, který ukazuje, jak Rediacc zálohuje velkou databázi. Jsme startup a zatím nemáme platící zákazníky, proto to berte jako scénář, pro který jsme produkt navrhli, ne jako hotovou případovou studii. Taková velikost vyžaduje objednávku Enterprise, která ji dovoluje: bez ní může mít aplikace nejvýše 1 TB.

## Problém

Mehmet vede DevOps v e-commerce firmě. Tým každý den vytváří **úplnou kopii** své databáze o velikosti 10 TB.

**Kde starý přístup selhává:**
* Každá úplná kopie znovu čte, odesílá a ukládá **celých 10 TB**
* Úložiště se zaplňuje, přestože se mezi dvěma dny mění jen málo
* Kopírování trvá hodiny a zasahuje do pracovní doby

## Dopad na provoz

* Náklady na úložiště se pro rozpočet IT staly **neudržitelnými**
* Zálohovací okna přesahovala dostupný čas na údržbu
* Během zálohování klesal výkon systému
* Kvůli neúplným zálohám rostlo riziko ztráty dat

## Řešení s Rediacc

Mehmet objevil Rediacc. S ním:

![Schéma zálohování](/img/backup-optimization.svg)

### Chytré zálohování
* Každou zálohu lze obnovit jako **úplnou zálohu**, ale fyzicky se ukládají jen **změněná data**
* Pokud se například v 10TB databázi **denně změní v průměru 100 GB**, systém **zaznamená jen těchto 100 GB**
* Každý snímek se **obnovuje přímo**, bez řetězce přírůstků. Tajné údaje uložené v Rediacc se s ním neobnoví a je potřeba je znovu nastavit příkazem `rdc repo secret set`

### Hlavní výhody

**1. Úspora nákladů**
* Při **100 GB** denních změn přidá měsíc denních záloh k prvním 10 TB **asi 3 TB** místo **300 TB** denních úplných kopií

**2. Funguje s libovolným prostředím**
* Rediacc zálohuje celý disk repozitáře, takže funguje s jakoukoli databází, která v něm běží, například **MySQL, PostgreSQL, MongoDB** nebo SQL Server
* Pro různé systémy není potřeba **zvláštní know-how**

**3. Rychlejší cykly, méně hardwaru**
* Pozdější zálohy nahrávají jen změny, takže trvají kratší dobu než první
* V tomto příkladu kopíruje každá pozdější záloha **o 99 % méně dat** než úplná kopie (100 GB místo 10 TB)

## Výsledek

S Rediacc tým:
* V tomto příkladu po měsíci ukládá **asi 13 TB** místo 300 TB
* Sjednotil postupy zálohování a obnovy
* Pokryl všechny potřeby různých databázových systémů **jediným řešením**
