---
title: Strategija unakrsnog sigurnosnog kopiranja
description: "Vaša sigurnosna kopija propada u trenutku kada i njezin stroj. Rediacc replicira snimke stanja na zaseban stroj, pa kvar jednog diska ne odnosi sve."
category: Use Cases
tags:
  - backup
  - migration
subcategory: resilience
order: 5
language: hr
sourceHash: "f117f85c835ef55c"
---

> **Kada se dogodi katastrofa, hoće li vaši podaci preživjeti? Čuvajte kopiju na drugom stroju.**

**Napomena:** Ovo je **primjer upotrebe** koji pokazuje kako Rediacc može riješiti ovaj problem. Ovi su scenariji moguće primjene, a ne dovršene studije slučaja.

**Krizni scenarij:** Poziv kupca otkriva ispad: **kvar diska**. Posljednja sigurnosna kopija na udaljenom poslužitelju za sigurnosne kopije bila je **stara 3 tjedna**. Podaci od nekoliko tjedana su nestali.

## Problem

Čuvati jedinu sigurnosnu kopiju na istom stroju kao i podatke koje štiti nije strategija. Jedan događaj može uništiti oboje:
* Kvarovi hardvera
* Kibernetički napadi
* Fizičke katastrofe poput rata, potresa, požara, poplave
* Pogreška koja izbriše cijeli stroj

**Traženje rješenja:**
* Odlučeno je sigurnosno kopirati 20 TB podataka na **udaljeni poslužitelj**
* No potpuna kopija tradicionalnim metodama traje **2 tjedna** i zagušuje vezu

## Posljedice krize

Nakon poziva kupca:
* Primjećuje se da **usluge ne rade**
* Otkriva se **kvar diska**
* Pri provjeri udaljenog poslužitelja za sigurnosne kopije ispostavlja se da je **posljednja sigurnosna kopija napravljena prije 3 tjedna**

**Rezultati:**
* Pokušaji ručnog oporavka diska **ne uspijevaju**
* Zbog gubitka podataka za 3 tjedna **otkazuju se ugovori s kupcima**
* **Ugled organizacije ozbiljno je narušen**

## Rješenje sa sustavom Rediacc

![Strategija unakrsnog sigurnosnog kopiranja](/img/cross-backup.svg)

### 1. **Prva sigurnosna kopija**
* Prvi prijenos 20 TB podataka na udaljeni poslužitelj traje 2 tjedna

### 2. **Unakrsne sigurnosne kopije svakog sata**
* Svakog se sata kopija na drugom stroju **ažurira**, ali se prenose **samo promijenjeni podaci**

### 3. **Priprema za katastrofe**
* Podaci se mogu sigurnosno kopirati čak i na poslužitelje **na drugim kontinentima**
* Ako se glavni stroj sruši, kopija iz posljednjeg satnog pokretanja može se pokrenuti na drugom stroju

## Rezultat

**Ušteda vremena:**
* Nakon prvog prijenosa svako pokretanje šalje **samo promijenjene podatke**, a ne ponovno 20 TB
* Kvar može izgubiti promjene od posljednjeg pokretanja, **najviše 1 sat** ako pokretanja završavaju na vrijeme

**Smanjenje troškova:**
* Svako satno pokretanje koristi samo onoliko propusnosti koliko je potrebno za njegove promjene

**Kontinuitet poslovanja:**
* Ako se glavni poslužitelj sruši, kopija se pokreće na drugom poslužitelju. Koliko to traje, ovisi o aplikaciji
