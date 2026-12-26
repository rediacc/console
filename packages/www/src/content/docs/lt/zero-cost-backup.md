---
title: "Atsarginės kopijos, kurios kopijuoja tik tai, kas pasikeitė"
description: "Kasdien darykite didelės duomenų bazės atsarginę kopiją ir saugokite tik nuo paskutinio karto pasikeitusius duomenis."
category: Use Cases
tags:
  - backup
  - storage
subcategory: resilience
order: 7
language: lt
sourceHash: "c81d9aebd85c1470"
---

> **Darykite atsargines kopijas kasdien, kopijuokite tik tai, kas pasikeitė.**

**Pastaba:** tai **panaudojimo atvejo pavyzdys**, rodantis, kaip Rediacc daro didelės duomenų bazės atsarginę kopiją. Esame startuolis, dar neturintis mokančių klientų, todėl laikykite tai scenarijumi, kuriam produktą sukūrėme, o ne baigta atvejo analize. Tokiam dydžiui reikia jį leidžiančio Enterprise užsakymo: be jo programa gali talpinti iki 1 TB.

## Problema

Mehmet vadovauja DevOps elektroninės prekybos įmonėje. Komanda kasdien daro **visą** savo 10 TB duomenų bazės **kopiją**.

**Kur senasis būdas nebetinka:**
* Kiekviena visa kopija iš naujo nuskaito, siunčia ir saugo **visus 10 TB**
* Duomenų saugykla prisipildo, nors per dieną pasikeičia mažai
* Kopijavimas trunka valandas ir užsitęsia į darbo laiką

## Krizės poveikis

* Duomenų saugojimo išlaidos tapo **nepakeliamos** IT biudžetui
* Atsarginių kopijų laikas viršijo turimą priežiūros laiką
* Darant atsargines kopijas sistemos našumas mažėjo
* Dėl nebaigtų atsarginių kopijų padidėjo duomenų praradimo rizika

## Rediacc sprendimas

Mehmet rado Rediacc. Štai kas pasikeitė:

![Atsarginių kopijų schema](/img/backup-optimization.svg)

### Išmanioji atsarginių kopijų technologija
* Kiekvieną kopiją galima atkurti kaip **visą atsarginę kopiją**, bet fiziškai saugomi tik **pasikeitę duomenys**
* Pavyzdžiui, jei 10 TB duomenų bazėje per dieną **vidutiniškai pasikeičia 100 GB**, sistema **įrašo tik tuos 100 GB**
* Kiekviena momentinė kopija **atkuriama tiesiogiai**, be prieauginių kopijų grandinės. Rediacc saugomos paslaptys kartu su ja negrįžta ir nustatomos iš naujo su `rdc repo secret set`

### Pagrindiniai pranašumai

**1. Mažesnės išlaidos**
* Kai per dieną pasikeičia **100 GB**, mėnuo kasdienių atsarginių kopijų prie pirmųjų 10 TB prideda **apie 3 TB**, o ne **300 TB** kasdienių visų kopijų

**2. Veikia su bet kokia technologijų visuma**
* Rediacc daro viso saugyklos disko atsarginę kopiją, todėl tinka bet kuriai joje veikiančiai duomenų bazei, pavyzdžiui, **MySQL, PostgreSQL, MongoDB** ar SQL Server
* Skirtingoms sistemoms nereikia **atskirų žinių**

**3. Greitesni ciklai, mažiau įrangos**
* Vėlesnės atsarginės kopijos įkelia tik tai, kas pasikeitė, todėl trunka trumpiau nei pirmoji
* Šiame pavyzdyje kiekviena vėlesnė kopija nukopijuoja **99% mažiau duomenų** nei visa kopija (100 GB vietoj 10 TB)

## Rezultatas

Su Rediacc komanda:
* Šiame pavyzdyje po mėnesio saugo **apie 13 TB**, o ne 300 TB
* Suvienodino atsarginių kopijų ir atkūrimo procesus
* Visus skirtingų duomenų bazių sistemų poreikius patenkino **vienu sprendimu**
