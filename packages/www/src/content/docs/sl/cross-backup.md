---
title: "Strategija navzkrižnega varnostnega kopiranja"
description: "Vaša varnostna kopija odpove v trenutku, ko odpove njen stroj. Rediacc posnetke stanja replicira na ločen stroj, da okvara enega diska ne vzame vsega s seboj."
category: Use Cases
tags:
  - backup
  - migration
subcategory: resilience
order: 5
language: sl
sourceHash: "f117f85c835ef55c"
---

> **Ali bodo vaši podatki preživeli katastrofo? Hranite kopijo na drugem stroju.**

**Opomba:** To je **primer uporabe**, ki prikazuje, kako lahko Rediacc reši to težavo. Ti scenariji so možne uporabe, ne dokončane študije primerov.

**Krizni scenarij:** Klic stranke razkrije izpad: **okvara diska**. Zadnja varnostna kopija oddaljenega strežnika za varnostne kopije je bila stara **3 tedne**. Izgubljeni so podatki več tednov.

## Težava

Edina varnostna kopija na istem stroju kot podatki, ki jih varuje, ni strategija. En sam dogodek lahko uniči oboje:
* Okvare strojne opreme
* Kibernetski napadi
* Fizične nesreče, kot so vojna, potres, požar, poplava
* Napaka, ki izbriše celoten stroj

**Iskanje rešitve:**
* Odločijo se, da bodo 20 TB podatkov varnostno kopirali na **oddaljeni strežnik**
* Vendar popolna kopija s tradicionalnimi metodami traja **2 tedna** in zasede povezavo

## Vpliv krize

Po klicu stranke:
* Opazijo, da **storitve ne delujejo**
* Odkrijejo **okvaro diska**
* Ob preverjanju oddaljenega strežnika za varnostne kopije ugotovijo, da je bila **zadnja varnostna kopija narejena pred 3 tedni**

**Posledice:**
* Poskusi ročne obnovitve diska **ne uspejo**
* Zaradi izgube 3 tednov podatkov **stranke odpovejo pogodbe**
* **Ugled organizacije je resno prizadet**

## Rešitev z Rediacc

![Strategija navzkrižnega varnostnega kopiranja](/img/cross-backup.svg)

### 1. **Prva varnostna kopija**
* Prvi prenos 20 TB podatkov na oddaljeni strežnik traja 2 tedna

### 2. **Urne navzkrižne varnostne kopije**
* Kopija na drugem stroju se vsako uro **posodobi na zadnje stanje**, prenesejo pa se **samo spremenjeni podatki**

### 3. **Priprava na scenarije katastrofe**
* Podatke je mogoče varnostno kopirati tudi na **strežnike na drugih celinah**
* Če glavni stroj odpove, lahko na drugem stroju zaženete kopijo iz zadnjega urnega zagona

## Rezultat

**Prihranek časa:**
* Po prvem prenosu vsak zagon pošlje **samo spremenjene podatke**, ne znova 20 TB
* Ob okvari se lahko izgubijo spremembe od zadnjega zagona, **do 1 ure**, če se zagoni končajo pravočasno

**Nižji stroški:**
* Vsak urni zagon porabi le toliko pasovne širine, kolikor je potrebujejo spremembe

**Neprekinjeno poslovanje:**
* Če glavni strežnik odpove, se kopija zažene na drugem strežniku. Kako dolgo to traja, je odvisno od aplikacije
