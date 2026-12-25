---
title: Bankų veiklos tęstinumas nutrūkus elektros tiekimui
description: Išlaikykite bankų veiklą nutrūkus elektros tiekimui, kopijuodami duomenis į kitą žemyną.
category: Use Cases
tags:
  - backup
  - migration
subcategory: resilience
order: 6
language: lt
sourceHash: "deb68d9e91d5ad5a"
---

> **Kai užgęsta šviesos, jūsų verslas veikia toliau.**

**Pastaba:** tai **panaudojimo atvejo pavyzdys**, parodantis, kaip Rediacc gali išspręsti šią problemą. Rediacc yra startuolis, o šie scenarijai yra galimi pritaikymai, ne įgyvendintų projektų aprašymai.

**Krizės scenarijus:** 2025 m. balandžio 28 d. Ispaniją ir Portugaliją ištiko didžiulis elektros tiekimo sutrikimas, prieš kurį Ispanijos tinkle staiga pakilo įtampa. Dėl jo sutriko svarbi IT infrastruktūra, ir dideli bankai bei technologijų įmonės neteko prieigos prie savo sistemų.

## Problema

Pirėnų pusiasalio elektros tinkle įvyko katastrofiška gedimų grandinė:

* **Įtampa tinkle pakilo** greitai ir nevaldomai
* Elektrinės, daugiausia Ispanijoje, **viena po kitos atsijungė**
* Ispanija ir Portugalija tapo **elektriškai izoliuotos** nuo Europos tinklo

**Poveikis verslui:**
* Duomenų centrai visoje Ispanijoje **iškart neteko elektros**
* Keliose vietose dėl valdymo sistemų gedimų neįsijungė atsarginiai generatoriai
* Bankų sistemos neveikė, todėl visoje šalyje nebuvo galima atlikti operacijų

**IT infrastruktūros sunkumai:**
* **Vietinės atsarginių kopijų sistemos** nepadėjo, nes buvo tame pačiame paveiktame regione
* **Avarinio atkūrimo procedūroms** reikėjo vietinės prieigos prie fizinių serverių
* **Veiklos tęstinumo planai** nenumatė visoje šalyje ilgiau nei 4 valandas trunkančio elektros tiekimo sutrikimo

## Krizės poveikis

Sutrikus IT paslaugoms:
* Visoje šalyje **vėlavo finansinės operacijos**
* Svarbūs verslo duomenys kelias valandas buvo nepasiekiami
* Didelės elektroninės prekybos platformos visiškai nustojo veikti
* Klientų aptarnavimo sistemos sutriko daugelyje sričių

## Rediacc sprendimas

Štai kaip bankas galėtų pasiruošti turėdamas antrą vietą kitame žemyne:

![Bankų veiklos tęstinumas nutrūkus elektros tiekimui](/img/blackout-continuity.svg)

### 1. **Duomenų kopijavimas į kitą žemyną**
* Pagrindinių bankinių duomenų bazių kopijos **pagal tvarkaraštį** siunčiamos į duomenų centrus Jungtinėse Valstijose
* Kopijoje yra paskutinio kopijavimo metu buvę duomenys. Vėlesnių pakeitimų joje nėra

### 2. **Sklandus veiklos perkėlimas**
* Ispanijos serveriams netekus elektros, komanda **paleidžia kopijas** JAV serveriuose ir nukreipia į jas domeną
* Klientai patiria pertrūkį, kol paleidžiamos kopijos ir persijungia domenas

### 3. **Paslaugų tęsimas nuotoliniu būdu**
* Nepaveiktų šalių skambučių centrai galėtų pasiekti nukopijuotas sistemas ir toliau aptarnauti klientus
* Mobiliosios bankininkystės programėlės toliau veiktų prisijungusios prie kitų duomenų centrų

## Galimas rezultatas

**Veiklos tęstinumas:**
* Bankas, turintis kopiją kitame regione, gali vėl aptarnauti klientus, nors vietoje elektros dar nėra

**Paslaugų tęstinumas:**
* Jis galėtų toliau vykdyti operacijas, kai įstaigos be antro regiono to negalėtų

**Finansinė apsauga:**
* Jis išvengtų nuostolių dėl nepavykusių operacijų, kurie kaupiasi kiekvieną mokėjimų sistemos prastovos valandą
* Po paskutinės kopijos atlikti pakeitimai lieka Ispanijos serveriuose, kol grįš elektra
