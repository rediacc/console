---
title: Atkūrimas grįžtant laiku atgal
description: "Atkurkite prieš kelias savaites ištrintus duomenis iš saugyklos momentinių kopijų, net kai įprastose atsarginėse kopijose jų nebėra."
category: Use Cases
tags:
  - backup
  - storage
subcategory: resilience
order: 2
language: lt
sourceHash: "e627d20115d988d3"
---

> **Kai kiti duomenis praranda visam laikui, jūs galite grįžti laiku atgal.**

**Pastaba:** tai **panaudojimo atvejo pavyzdys**, parodantis, kaip Rediacc sprendžia tokią problemą. Rediacc yra startuolis. Tai tikroviški scenarijai, kuriems produktas sukurtas, o ne įgyvendintų projektų aprašymai.

**Krizės scenarijus:** naujas darbuotojas prieš 3 savaites **netyčia ištrynė** svarbias veikiančios duomenų bazės eilutes. Jūsų atsarginių kopijų sistema saugo tik 2 savaičių istoriją. Esant įprastai sąrankai tie duomenys prarasti.

## Problema

Mehmet prižiūri didelės el. prekybos platformos duomenų bazę. Vieną rytą klientai ima skųstis, kad ankstesnių užsakymų įrašų **nebematyti**. Jis ima aiškintis. Neseniai įdarbintas inžinierius prieš 3 savaites **netyčia ištrynė** svarbias veikiančios duomenų bazės eilutes, **prisijungęs prie veikiančios duomenų bazės, o ne prie bandomosios aplinkos**. Klasikinė klaida. Kiekvienas duomenų bazių administratorius ją yra padaręs pats arba matęs, kaip ją padaro naujokas.

**Esama atsarginių kopijų sistema:**
* Visos atsarginės kopijos daromos kartą per savaitę
* **Prieauginės atsarginės kopijos** įrašomos kasdien

**Dilema:** duomenys ištrinti **anksčiau, nei padaryta seniausia dar saugoma atsarginė kopija**, todėl prarastų duomenų nėra jokiame atsarginės kopijos faile. Kasdienėse kopijose yra **tik pastarųjų 2 savaičių pakeitimai**, todėl **ištrintų eilučių atkurti neįmanoma**.

## Krizės poveikis

Dėl prarastų duomenų:
* Įmonė **negali įvykdyti klientų pinigų grąžinimo prašymų**
* Mokėjimų sistemoje atsiranda neatitikimų
* Skundai greitai plinta socialiniuose tinkluose

**Rezultatai:**
* Klientų aptarnavimo komanda patiria **didelį spaudimą**
* Organizacijos reputacija **greitai gadinama**
* Rankinis duomenų atkūrimas grąžina **tik dalį duomenų**

**Papildomas sunkumas:**
* Kad sumažintų saugojimo išlaidas, organizacija saugo **tik paskutinių 2 savaičių atsargines kopijas**
* Ištrintų duomenų **naujausiose atsarginėse kopijose** nėra

## Rediacc sprendimas

Štai kokią laiko mašinos sąranką Mehmet sukuria su Rediacc:

![Time Travel Recovery](/img/time-travel-recovery.svg)

### 1. **Momentinės kopijos**
* Pagal atsarginių kopijų strategiją kas valandą daroma saugyklos momentinė kopija, o pagal saugojimo politiką kopijos laikomos ilgiau nei 3 savaites
* Šios momentinės kopijos apima ir akimirkas prieš pat duomenų ištrynimą

### 2. **Grįžimas laiku atgal**
* Mehmet komanda `rdc backup restore --at` pasirenka laiką prieš pat ištrynimą
* Prieš 3 savaites daryta momentinė kopija atkuriama nauju pavadinimu šalia veikiančios duomenų bazės. Kiek tai trunka, priklauso nuo jos dydžio

### 3. **Visiškas atkūrimas**
* Atkurtoje kopijoje ištrintos eilutės tebėra. Mehmet nukopijuoja jas atgal į veikiančią duomenų bazę
* Atkūrimas negrąžina Rediacc saugomų paslapčių. Kopijai reikalingas paslaptis Mehmet nustato iš naujo komanda `rdc repo secret set`

## Rezultatas

* Ištrintos eilutės **vėl yra veikiančioje duomenų bazėje**
* Atkūrimo metu veikianti duomenų bazė **veikė toliau**
* Kiekviena valandinė momentinė kopija saugojo **tik pasikeitusius duomenis**
