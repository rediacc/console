---
title: "Kryžminių atsarginių kopijų strategija"
description: "Jūsų atsarginė kopija prarandama tą pačią akimirką, kai sugenda jos įrenginys. Rediacc replikuoja momentines kopijas į atskirą įrenginį, kad vieno disko gedimas nenusineštų visko."
category: Use Cases
tags:
  - backup
  - migration
subcategory: resilience
order: 5
language: lt
sourceHash: "f117f85c835ef55c"
---

> **Ar jūsų duomenys išliks, kai įvyks avarija? Laikykite kopiją kitame įrenginyje.**

**Pastaba:** tai **naudojimo pavyzdys**, rodantis, kaip Rediacc gali spręsti šią problemą. Šie scenarijai yra galimi taikymai, o ne užbaigtos atvejų analizės.

**Krizės scenarijus:** kliento skambutis atskleidžia sutrikimą: **disko gedimas**. Paskutinė atsarginė kopija nuotoliniame atsarginių kopijų serveryje buvo **3 savaičių senumo**. Kelių savaičių duomenys prarasti.

## Problema

Vienintelė atsarginė kopija tame pačiame įrenginyje kaip ir saugomi duomenys nėra strategija. Vienas įvykis gali sunaikinti ir viena, ir kita:
* Aparatinės įrangos gedimai
* Kibernetinės atakos
* Fizinės nelaimės: karas, žemės drebėjimas, gaisras, potvynis
* Klaida, ištrinanti viso įrenginio turinį

**Ieškant sprendimo:**
* Nusprendžiama 20 TB duomenų atsarginę kopiją daryti **nuotoliniame serveryje**
* Tačiau pilna kopija tradiciniais būdais trunka **2 savaites** ir užkemša ryšį

## Krizės pasekmės

Po kliento skambučio:
* Pastebima, kad **paslaugos neveikia**
* Nustatomas **disko gedimas**
* Patikrinus nuotolinį atsarginių kopijų serverį paaiškėja, kad **paskutinė atsarginė kopija daryta prieš 3 savaites**

**Rezultatai:**
* Rankiniai disko atkūrimo bandymai **nepavyksta**
* Praradus 3 savaičių duomenis, **klientai nutraukia sutartis**
* Smarkiai **nukenčia** organizacijos **reputacija**

## Rediacc sprendimas

![Kryžminių atsarginių kopijų strategija](/img/cross-backup.svg)

### 1. **Pirmoji atsarginė kopija**
* Pirmą kartą 20 TB duomenų perkėlimas į nuotolinį serverį trunka 2 savaites

### 2. **Kryžminės atsarginės kopijos kas valandą**
* Kas valandą kitame įrenginyje esanti kopija **atnaujinama**, bet perkeliami **tik pasikeitę duomenys**

### 3. **Pasirengimas avarijų scenarijams**
* Atsargines kopijas galima daryti net į **kituose žemynuose** esančius serverius
* Jei sugenda pagrindinis įrenginys, kopiją iš paskutinio valandinio paleidimo galima paleisti kitame įrenginyje

## Rezultatas

**Sutaupytas laikas:**
* Po pirmojo perkėlimo kiekvienas paleidimas siunčia **tik pasikeitusius duomenis**, o ne visus 20 TB iš naujo
* Gedimo atveju galima prarasti pakeitimus nuo paskutinio paleidimo, **iki 1 valandos**, kai paleidimai baigiasi laiku

**Mažesnės sąnaudos:**
* Kiekvienas valandinis paleidimas naudoja tik tiek pralaidumo, kiek reikia jo pakeitimams

**Veiklos tęstinumas:**
* Sugedus pagrindiniam serveriui, kopija paleidžiama antrame serveryje. Kiek tai trunka, priklauso nuo programos
