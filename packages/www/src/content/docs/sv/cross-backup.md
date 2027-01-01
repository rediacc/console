---
title: Strategi för korsvis säkerhetskopiering
description: "Din säkerhetskopia går förlorad i samma stund som maskinen den ligger på. Rediacc replikerar ögonblicksbilder till en separat maskin, så att ett diskfel inte tar med sig allt."
category: Use Cases
tags:
  - backup
  - migration
subcategory: resilience
order: 5
language: sv
sourceHash: "f117f85c835ef55c"
---

> **Överlever dina data när katastrofen kommer? Ha en kopia på en annan maskin.**

**Obs!** Detta är ett **exempel på ett användningsfall** som visar hur Rediacc kan lösa det här problemet. Scenarierna är möjliga tillämpningar, inte genomförda fallstudier.

**Krisscenario:** Ett kundsamtal avslöjar avbrottet: ett **diskfel**. Den senaste säkerhetskopian på fjärrservern var **3 veckor gammal**. Flera veckors data är borta.

## Problemet

Att ha sin enda säkerhetskopia på samma maskin som de data den skyddar är ingen strategi. En enda händelse kan förstöra båda:
* Hårdvarufel
* Cyberattacker
* Fysiska katastrofer som krig, jordbävning, brand och översvämning
* Ett misstag som raderar hela maskinen

**Man söker en lösning:**
* Man beslutar att säkerhetskopiera 20 TB data till **en fjärrserver**
* En fullständig kopia med traditionella metoder tar dock **2 veckor** och fyller förbindelsen

## Krisens följder

Efter ett kundsamtal:
* Man märker att **tjänsterna inte fungerar**
* Ett **diskfel** upptäcks
* När fjärrservern för säkerhetskopior kontrolleras förstår man att **den senaste säkerhetskopian togs för 3 veckor sedan**

**Resultat:**
* Manuella försök att rädda disken **misslyckas**
* På grund av 3 veckors förlorade data **sägs kundavtal upp**
* Organisationens **anseende skadas allvarligt**

## Lösningen med Rediacc

![Strategi för korsvis säkerhetskopiering](/img/cross-backup.svg)

### 1. **Första säkerhetskopian**
* Första gången 20 TB data överförs till en fjärrserver tar det 2 veckor

### 2. **Korsvisa säkerhetskopior varje timme**
* Varje timme **uppdateras** kopian på den andra maskinen, men **bara ändrade data** överförs

### 3. **Förberedelse för katastrofscenarier**
* Data kan säkerhetskopieras även till servrar på **andra kontinenter**
* Om huvudmaskinen kraschar kan kopian från den senaste timkörningen startas på den andra maskinen

## Resultat

**Tidsbesparing:**
* Efter den första överföringen skickar varje körning **bara ändrade data**, inte de 20 TB igen
* Ett fel kan göra att ändringarna sedan den senaste körningen går förlorade, **upp till 1 timme** när körningarna blir klara i tid

**Lägre kostnad:**
* Varje timkörning använder bara den bandbredd som ändringarna behöver

**Kontinuitet i verksamheten:**
* Om huvudservern kraschar startar kopian på den andra servern. Hur lång tid det tar beror på applikationen
