---
title: Atnaujinimai be rizikos
description: Be rizikos išbandykite duomenų bazių atnaujinimus naudodami momentines atšakas, atsargines kopijas pagal tvarkaraštį ir atšakos pavertimą pagrindine saugykla.
category: Use Cases
tags:
  - forking
  - backup
subcategory: resilience
order: 4
language: lt
sourceHash: "723b6fe2c2aba9e6"
---

> **Išbandykite viską. Nerizikuokite niekuo. Atnaujinkite užtikrintai.**

Trumpa pastaba: Rediacc dar neturi klientų, naudojančių ją gamybinėje aplinkoje. Tai panaudojimo pavyzdys, rodantis, kaip architektūra praktiškai veikia tokiu atveju, o ne tikro diegimo atvejo analizė. Tokiam dydžiui reikia jį leidžiančio Enterprise užsakymo: be jo programa gali talpinti iki 1 TB.

**Krizės scenarijus:** atnaujinant duomenų bazę įvyko **netikėta klaida**, dėl kurios nebuvo galima nei grįžti į senąją versiją, nei pereiti prie naujosios. Klientai negalėjo prisijungti prie sistemų, o daugiau kaip 5000 darbuotojų negalėjo dirbti. Vienintelė išeitis buvo atkurti visą sistemą, o tai kainavo daug inžinierių valandų, kol verslas neveikė.

## Problema

Mehmetas valdo gamybines duomenų bazes, kurių jo komanda negali sau leisti išjungti. Šiandien jis atnaujina **100 TB PostgreSQL duomenų bazę iš 13 versijos į 14**. Jo planas:

1. **Padaryti atsarginę kopiją** → tačiau dėl duomenų dydžio tai trunka **kelias dienas**
2. **Atnaujinti savaitgalį** → skyriams pranešama apie sutrikimą **šeštadienį 01:00-05:00**

## Krizės poveikis

* Atnaujinant įvyksta **netikėta klaida**
* Duomenų bazės **negalima nei grąžinti į senąją versiją, nei perkelti į naująją**
* Net išorės pagalbos komandos negali išspręsti problemos

**Pasekmės:**
* Klientai **negali naudotis mokėjimų ir užsakymų sistemomis**
* Organizacijos darbuotojai (**daugiau kaip 5000 žmonių**) negali dirbti
* Prasideda **reputacijos praradimas** ir daugėja skundų

**Laikinas sprendimas:**
* Paskutinė atsarginė kopija įkeliama į **naują serverį** → **aparatinės įrangos kaina padvigubėja**
* Ketvirtadienio ir penktadienio duomenys yra **tik veikiančioje aplinkoje**, todėl dalis duomenų prarandama
* Atsiranda **dvi skirtingų versijų duomenų bazės** → daugėja neatitikimų

## Rediacc sprendimas

Štai kas pasikeičia su Rediacc:

![Atnaujinimai be rizikos](/img/risk-free-upgrades.svg)

### 1. **Momentinis klonavimas**
* **100 TB duomenų bazės klonas sukuriamas per kelias sekundes**
* Atnaujinimas išbandomas **nepaveikiant veikiančios sistemos**

### 2. **Suplanuotos atsarginės kopijos**
* Kas valandą vykdoma [atsarginių kopijų strategija](/lt/docs/backup-restore-schedules) išsaugo atkūrimo tašką kiekvienai valandai, o kiekvienas vykdymas įkelia tik pasikeitusius langelius
* Per bandymą nepavykęs žingsnis kartojamas iš naujos atšakos; atsarginės kopijos yra veikiančios sistemos atkūrimo taškai, o ne įrašas apie tai, kuris žingsnis nepavyko

### 3. **Atšakos pavertimas pagrindine (promote)**
* Jei atnaujinimas atšakoje nepavyksta, **veikianti aplinka nepaveikiama**
* Jei pavyksta, `rdc repo promote` veikiančios saugyklos duomenis pakeičia atšakos duomenimis, išlaikydama saugyklos tapatybę, o senuosius duomenis palieka kaip atsarginę atšaką; tą atšaką pavertus pagrindine, grįžtama atgal
* Sukeitimo metu ši komanda sustabdo abi saugyklas, o po atšakos sukūrimo veikiančioje sistemoje įrašyti duomenys į naujuosius nepatenka, nebent atnaujinimas pakartojamas veikiančioje saugykloje arba įrašymas prieš tai užšaldomas (`rdc repo freeze`)

## Rezultatas

**Sutaupytas laikas ir pinigai:**
* Visa kopija bandymui paruošta **per kelias sekundes, o ne per kelias dienas, kiek trunka atsarginė kopija**; pirmoji 100 TB atsarginė kopija vis tiek trunka tiek, kiek trunka įkėlimas

**Atnaujinimas be rizikos:**
* Klaidos pirmiausia rastos atšakoje, **dar nepalietus veikiančios sistemos**

**Trumpa, suplanuota prastova:**
* Vienintelis sutrikimas yra saugyklų sustabdymas ir sukeitimas, o ne visas savaitgalio langas
