---
title: Bankdrift under strømafbrydelse
description: Oprethold bankens drift under strømafbrydelser med spejling af data mellem kontinenter.
category: Use Cases
tags:
  - backup
  - migration
subcategory: resilience
order: 6
language: da
sourceHash: "deb68d9e91d5ad5a"
---

> **Når lyset går ud, fortsætter din forretning.**

**Bemærk:** Dette er et **eksempel på en anvendelse**, der viser, hvordan Rediacc kan løse dette problem. Rediacc er en startup, og scenarierne viser mulige anvendelser, ikke gennemførte casestudier.

**Krisescenarie:** En massiv strømafbrydelse ramte Spanien og Portugal den 28. april 2025, efter at spændingen i det spanske elnet var steget hurtigt. Strømafbrydelsen lagde kritisk it-infrastruktur ned, så store banker og teknologivirksomheder mistede adgangen til deres systemer.

## Problemet

Elnettet på Den Iberiske Halvø blev ramt af en katastrofal kædereaktion af fejl:

* **Spændingen i elnettet steg** hurtigt og ude af kontrol
* Kraftværker, de fleste af dem i Spanien, **koblede fra ét efter ét**
* Spanien og Portugal blev **elektrisk isoleret** fra det europæiske elnet

**Konsekvenser for virksomhederne:**
* Datacentre i hele Spanien mistede **strømmen med det samme**
* Flere steder startede nødgeneratorerne ikke på grund af fejl i kontrolsystemerne
* Banksystemer gik offline, så der ingen steder i landet kunne gennemføres transaktioner

**Udfordringer for it-infrastrukturen:**
* **Lokale backupsystemer** var virkningsløse, fordi de lå i den samme ramte region
* **Procedurer for nødgendannelse** byggede på lokal adgang til fysiske servere
* **Planer for forretningskontinuitet** tog ikke højde for et landsdækkende strømsvigt på mere end 4 timer

## Krisens konsekvenser

Afbrydelsen af it-tjenesterne betød:
* **Finansielle transaktioner blev forsinket** i hele landet
* Kritiske forretningsdata var utilgængelige i timevis
* Store e-handelsplatforme var helt nede
* Kundeservicesystemer svigtede i flere brancher

## Rediaccs løsning

Sådan kunne en bank forberede sig med en ekstra lokation på et andet kontinent:

![Bankdrift under strømafbrydelse](/img/blackout-continuity.svg)

### 1. **Spejling af data mellem kontinenter**
* Kopier af bankens centrale databaser sendes til datacentre i USA **efter en tidsplan**
* Hver kopi er lige så gammel som den seneste kørsel. Senere ændringer er ikke med

### 2. **Glidende omstilling af driften**
* Når de spanske servere mister strømmen, **starter teamet kopierne** på serverne i USA og peger domænet over på dem
* Kunderne oplever en afbrydelse, indtil kopierne kører, og domænet er skiftet

### 3. **Fortsat service fra afstand**
* Callcentre i lande, der ikke er ramt, kunne tilgå de replikerede systemer og fortsætte kundesupporten
* Mobilbankapps ville blive ved med at fungere ved at forbinde til de alternative datacentre

## Muligt resultat

**Forretningskontinuitet:**
* En bank med en kopi i en anden region kan betjene kunderne igen, mens den lokale strøm stadig er væk

**Kontinuitet i servicen:**
* Den kunne fortsætte med at behandle transaktioner, mens pengeinstitutter uden en anden region ikke kunne

**Økonomisk beskyttelse:**
* Den ville undgå de tab fra mislykkede transaktioner, der løber op for hver time, et betalingssystem er nede
* Ændringer foretaget efter den seneste kopi bliver på de spanske servere, indtil strømmen er tilbage
