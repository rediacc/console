---
title: Dinamično prilagajanje virov
description: Zgradite arhitekturo v oblaku z neomejeno prilagodljivostjo za učenje UI in dinamične delovne obremenitve.
category: Use Cases
tags:
  - storage
  - operations
subcategory: scaling
order: 1
language: sl
sourceHash: "ba3896538af7b133"
---

> **Je vaša arhitektura v oblaku toga? Gradite z neomejeno prilagodljivostjo.**

**Opomba:** To je **primer uporabe**, ki prikazuje, kako lahko Rediacc reši to težavo. Rediacc je zagonsko podjetje, ti scenariji pa so možni načini uporabe in ne zaključene študije primerov.

**Krizni scenarij:** Čas učenja UI se je **podaljšal 2- do 3-krat**, kar je povzročilo zamude pri projektih. Inženirji so med čakanjem na vire izgubljali veliko produktivnosti, kar je ogrožalo konkurenčno prednost organizacije.

## Težava

Programski inženirji v organizaciji imajo težave z zmogljivostjo strežnikov **na lastni infrastrukturi**, ki jih uporabljajo za **učenje modelov UI**:
* Med **delovnim časom** (08:00-17:00) zahteve do strežnikov dosežejo 99 % zmogljivosti
* Učenje potrebuje veliko procesorske moči, strojna oprema pa zanj **ne zadošča**

**Iskanje rešitve:**
* Strošek nadgradnje strežnikov se zaradi **6-7 ur dnevne uporabe** **ne zdi primeren**
* Razmišljajo o selitvi v oblak, vendar sta oviri **strošek prenosa podatkov** in **težave s sinhronizacijo**

## Vpliv krize

* Čas učenja UI se **podaljša 2- do 3-krat**, projekti zamujajo
* Inženirji med čakanjem na vire **izgubljajo produktivnost**
* Organizaciji grozi, da **postopoma izgubi konkurenčno prednost**

## Rešitev z Rediacc

Sistemski inženir Yüksel z Rediacc razvije **hibridni model**:

![Hibridno prilagajanje v oblaku](/img/hybrid-cloud-scaling.svg)

### 1. **Takojšnja selitev v oblak**
* Med delovnim časom se storitve z lastne infrastrukture klonirajo v oblak **z vsemi podatki in konfiguracijami**

### 2. **Dinamično prilagajanje**
* Strežniki v oblaku se najamejo **v obsegu, ki ga potrebuje učenje UI**
* Procesorska moč raste s številom najetih strežnikov

### 3. **Nočna sinhronizacija**
* Ob koncu delovnega dne ekipa **povleče kopijo iz oblaka nazaj** v okolje na lastni infrastrukturi
* Inženirji, ki delajo ponoči, nadaljujejo delo z **najnovejšimi podatki**

## Rezultat

**Prednost pri stroških:**
* Strežniki v oblaku se najemajo **po urah** in samo takrat, ko so potrebni
* Potreba po nadgradnji strežnikov na lastni infrastrukturi **je odpadla**

**Večja zmogljivost:**
* Učenje teče na najetih strežnikih in ne čaka več na lastne
* Inženirji med delovnim časom ne čakajo več na prost strežnik

**Prilagodljivo delo:**
* Povlečena kopija nadomesti tisto na lastni infrastrukturi, zato se dela na **eni strani naenkrat**
* Nočna izmena dela s **stanjem ob zadnjem vlečenju**
