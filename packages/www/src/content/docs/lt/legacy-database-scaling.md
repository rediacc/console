---
title: Senų duomenų bazių plėtimas
description: "Plėskite senas duomenų bazes be perkėlimo: reguliariai kopijuokite duomenis į kitus serverius ir paskirstykite skaitymo užklausas."
category: Use Cases
tags:
  - migration
  - forking
subcategory: scaling
order: 3
language: lt
sourceHash: "2655892f756dd63a"
---

> **Sena duomenų bazė jus stabdo. Išsilaisvinkite jos nesugadindami.**

**Pastaba:** tai **panaudojimo atvejo pavyzdys**, parodantis, kaip Rediacc gali išspręsti šią problemą. Rediacc yra startuolis, o šie scenarijai yra galimi pritaikymai, ne įgyvendintų projektų aprašymai.

**Krizės scenarijus:** nors su Kubernetes serverių skaičius padidintas 10 kartų, našumas pagerėjo tik 2 kartus. Klientai skundėsi lėtomis užklausomis, išlaidos augo be patenkinamų rezultatų, o reputacijai grėsė pavojus.

## Problema

Organizacijos paslaugos debesijos aplinkoje **sunkiai spėjo atsakyti**. Ieškodama sprendimo, programinės įrangos komanda:
* Atliko **horizontalųjį plėtimą su Kubernetes** ir **padidino serverių skaičių 10 kartų**
* Našumas pagerėjo **tik 2 kartus**

**Kliūties nustatymas:**
* Paaiškėjo, kad problemos šaltinis yra **sena duomenų bazė, kurios negalima išplėsti**
* Duomenų bazė negalėjo veikti paskirstytai, kaip šiuolaikinėse architektūrose

**Dilema:**
* Perėjimas prie šiuolaikinės duomenų bazės **galėjo trukti ne vienus metus** → reikėjo perrašyti kodą, perkelti duomenis ir testuoti
* Tokios išlaidos ir laiko praradimas buvo nepriimtini

## Krizės poveikis

* Klientai skundžiasi **lėtomis užklausomis**
* Serverių išlaidos auga, bet **našumas nepatenkina**
* Konkurencingoje rinkoje didėja **reputacijos praradimo** rizika

## Rediacc sprendimas

Sistemų inžinierius Yüksel naudoja Rediacc kryžminių atsarginių kopijų funkciją:

![Senos duomenų bazės plėtimas](/img/legacy-scaling.svg)

### 1. **Reguliarios duomenų kopijos**
* Senos duomenų bazės pakeitimai buvo perduodami į kitus serverius **kas 10-15 minučių**
* Perduodami **tik pasikeitę duomenys**, o ne visa duomenų bazė

### 2. **Užklausų paskirstymas**
* Skaitymo užklausos buvo **paskirstytos keliems įrenginiams**. Klasteryje jas paskirsto Rediacc. Atskiruose serveriuose programa turi pati jas ten siųsti
* Kad duomenys liktų neprieštaringi, rašymo operacijos liko **pagrindinėje duomenų bazėje**

### 3. **Plėtimas mažomis išlaidomis**
* Sena duomenų bazė buvo sustiprinta papildomais serveriais **jos nekeičiant**
* Naujos aparatinės įrangos pirkti nereikėjo → siekiant optimizuoti išlaidas, **debesijos serveriai buvo nuomojami valandomis**

## Rezultatas

**Našumo augimas:**
* Skaitymo užklausos paskirstytos keliems serveriams, todėl pagrindinei duomenų bazei jų tenka mažiau
* Prireikus galima pridėti daugiau serverių skaitymo užklausoms

**Išlaidų kontrolė:**
* Senos sistemos perrašyti nereikėjo → **finansiniai ištekliai buvo išsaugoti**

**Sutaupytas laikas:**
* Nereikia nei perrašyti sistemos, nei pereiti prie kitos duomenų bazės
* Kopijos gali būti iki 15 minučių senumo. Tai tinka ataskaitoms ir paieškoms, bet ne užklausoms, kurioms reikia naujausių duomenų
