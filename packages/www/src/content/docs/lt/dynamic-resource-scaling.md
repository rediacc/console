---
title: Dinaminis išteklių mastelio keitimas
description: Kurkite neribotai lanksčią debesijos architektūrą DI mokymui ir kintantiems darbo krūviams.
category: Use Cases
tags:
  - storage
  - operations
subcategory: scaling
order: 1
language: lt
sourceHash: "ba3896538af7b133"
---

> **Ar jūsų debesijos architektūra nelanksti? Kurkite neribotai lanksčiai.**

**Pastaba:** tai **panaudojimo atvejo pavyzdys**, parodantis, kaip Rediacc gali išspręsti šią problemą. Rediacc yra startuolis, o šie scenarijai yra galimi pritaikymai, ne įgyvendintų projektų aprašymai.

**Krizės scenarijus:** DI mokymo trukmė **pailgėjo 2-3 kartus**, todėl vėlavo projektai. Laukdami išteklių inžinieriai patyrė didelių produktyvumo nuostolių, ir tai kėlė grėsmę organizacijos konkurenciniam pranašumui.

## Problema

Organizacijos programinės įrangos inžinieriai susiduria su **savų** serverių, naudojamų **DI modeliams mokyti**, našumo problemomis:
* **Darbo valandomis** (08:00-17:00) serverių apkrova siekia 99 % pajėgumo
* Mokymui reikia daug skaičiavimo galios, ir aparatinės įrangos jam **nepakanka**

**Sprendimo paieška:**
* Serverių atnaujinimo kaina **laikoma netinkama**, nes jie **naudojami 6-7 valandas per dieną**
* Nors svarstomas perėjimas į debesiją, kliūtys yra **duomenų perdavimo kaina** ir **sinchronizavimo sunkumai**

## Krizės poveikis

* DI mokymo trukmė **pailgėja 2-3 kartus**, projektai vėluoja
* Inžinieriai **praranda produktyvumą** laukdami išteklių
* Organizacijai gresia **palaipsniui prarasti konkurencinį pranašumą**

## Rediacc sprendimas

Sistemų inžinierius Yüksel su Rediacc sukuria **hibridinį modelį**:

![Hibridinis debesijos mastelio keitimas](/img/hybrid-cloud-scaling.svg)

### 1. **Momentinis perkėlimas į debesiją**
* Darbo valandomis savų serverių paslaugos klonuojamos į debesiją **su visais duomenimis ir konfigūracijomis**

### 2. **Dinaminis mastelio keitimas**
* Debesijos aplinkoje išsinuomojama **tiek serverių, kiek reikia DI mokymui**
* Skaičiavimo galia auga kartu su išsinuomotų serverių skaičiumi

### 3. **Naktinis sinchronizavimas**
* Darbo dienos pabaigoje komanda **atsisiunčia debesijos kopiją atgal** į savo serverius
* Naktį dirbantys inžinieriai tęsia darbą su **naujausiais duomenimis**

## Rezultatas

**Sąnaudų pranašumas:**
* Debesijos serveriai nuomojami **valandomis**, tik kol jų reikia
* Poreikis atnaujinti savus serverius **išnyko**

**Didesnis našumas:**
* Mokymas vyksta nuomojamuose serveriuose ir nebelaukia savų
* Darbo valandomis inžinieriai nebelaukia laisvo serverio

**Lankstus darbas:**
* Atsisiųsta kopija pakeičia esančią savame serveryje, todėl dirbama **vienoje pusėje vienu metu**
* Naktinė pamaina dirba su **paskutinio atsisiuntimo būsena**
