---
title: Strategi for krydsbackup
description: "Din sikkerhedskopi går tabt i samme øjeblik som dens maskine. Rediacc replikerer snapshots til en separat maskine, så én diskfejl ikke tager det hele med sig."
category: Use Cases
tags:
  - backup
  - migration
subcategory: resilience
order: 5
language: da
sourceHash: "f117f85c835ef55c"
---

> **Når katastrofen rammer, overlever dine data så? Hav en kopi på en anden maskine.**

**Bemærk:** Dette er et **eksempel på en anvendelse**, der viser, hvordan Rediacc kan løse dette problem. Scenarierne er mulige anvendelser, ikke afsluttede casestudier.

**Krisescenarie:** Et opkald fra en kunde afslører nedbruddet: **diskfejl**. Den seneste sikkerhedskopi på den eksterne backupserver var **3 uger gammel**. Det er flere ugers data, væk.

## Problemet

At have sin eneste sikkerhedskopi på samme maskine som de data, den beskytter, er ikke en strategi. Én hændelse kan ødelægge begge dele:
* Hardwarefejl
* Cyberangreb
* Fysiske katastrofer som krig, jordskælv, brand og oversvømmelse
* En fejl, der sletter hele maskinen

**Jagten på en løsning:**
* Man beslutter at sikkerhedskopiere 20 TB data til **en ekstern server**
* En fuld kopi med traditionelle metoder tager dog **2 uger** og optager hele forbindelsen

## Krisens konsekvenser

Efter et opkald fra en kunde:
* Man opdager, at **tjenesterne ikke virker**
* Der konstateres en **diskfejl**
* Da den eksterne backupserver kontrolleres, går det op for dem, at **den seneste sikkerhedskopi blev taget for 3 uger siden**

**Resultater:**
* Forsøg på at gendanne disken manuelt **mislykkes**
* På grund af 3 ugers datatab **opsiges kundekontrakter**
* Organisationens **omdømme lider alvorlig skade**

## Løsningen med Rediacc

![Strategi for krydsbackup](/img/cross-backup.svg)

### 1. **Første sikkerhedskopi**
* Første gang 20 TB data overføres til en ekstern server, tager det 2 uger

### 2. **Krydsbackup hver time**
* Hver time bliver kopien på den anden maskine bragt **ajour**, men **kun ændrede data** overføres

### 3. **Forberedelse på katastrofescenarier**
* Data kan endda sikkerhedskopieres til servere **på et andet kontinent**
* Hvis hovedmaskinen går ned, kan kopien fra den seneste timekørsel startes på den anden maskine

## Resultat

**Sparet tid:**
* Efter den første overførsel sender hver kørsel **kun de ændrede data**, ikke alle 20 TB igen
* En fejl kan medføre tab af ændringerne siden den seneste kørsel, **op til 1 time**, når kørslerne bliver færdige til tiden

**Lavere omkostninger:**
* Hver timekørsel bruger kun den båndbredde, dens ændringer kræver

**Forretningskontinuitet:**
* Hvis hovedserveren går ned, startes kopien på den anden server. Hvor lang tid det tager, afhænger af applikationen
