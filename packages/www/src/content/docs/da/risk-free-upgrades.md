---
title: Opgraderinger uden risiko
description: Test databaseopgraderinger uden risiko med øjeblikkelige forks, planlagte sikkerhedskopier og en forfremmelse.
category: Use Cases
tags:
  - forking
  - backup
subcategory: resilience
order: 4
language: da
sourceHash: "723b6fe2c2aba9e6"
---

> **Test alt. Risiker intet. Opgrader med ro i maven.**

En kort bemærkning: Rediacc har endnu ingen kunder i produktion. Dette er et eksempel på en anvendelse, der viser, hvordan arkitekturen håndterer scenariet i praksis, ikke et casestudie fra en rigtig udrulning. En sådan størrelse kræver en Enterprise-ordre, der tillader det: uden den kan en app rumme op til 1 TB.

**Krisescenarie:** Under en databaseopgradering opstod en **uventet fejl**, som gjorde det umuligt at gå tilbage til den gamle version eller videre til den nye. Kunderne kunne ikke få adgang til systemerne, og over 5.000 medarbejdere kunne ikke arbejde. Den eneste udvej var en fuld gendannelse af systemet, som kostede ingeniørerne mange timers arbejde, mens virksomheden var offline.

## Problemet

Mehmet administrerer produktionsdatabaser, som hans team ikke har råd til at tage offline. I dag skal han opgradere en **PostgreSQL-database på 100 TB fra version 13 til 14**. Hans plan:

1. **Tage en sikkerhedskopi** → Men det tager **flere dage** på grund af datamængden
2. **Udføre opgraderingen i weekenden** → Afdelingerne får besked om et driftsstop **lørdag kl. 01.00-05.00**

## Krisens konsekvenser

* Der opstår en **uventet fejl** under opgraderingen
* Databasen **kan hverken gå tilbage til den gamle version eller videre til den nye**
* Selv eksterne supportteams kan ikke løse problemet

**Konsekvenser:**
* Kunderne **kan ikke få adgang til betalings- og ordresystemer**
* Organisationens medarbejdere (**over 5.000 personer**) kan ikke arbejde
* **Omdømmet lider skade**, og der kommer flere og flere klager

**Midlertidig løsning:**
* Den seneste sikkerhedskopi indlæses på **en ny server** → **Hardwareudgiften fordobles**
* Data fra torsdag og fredag findes **kun i produktionsmiljøet**, så der sker datatab
* Der opstår **to databaser med forskellige versioner** → Inkonsistenserne øges

## Rediaccs løsning

Sådan ændrer det sig med Rediacc:

![Opgraderinger uden risiko](/img/risk-free-upgrades.svg)

### 1. **Øjeblikkelig kloning**
* En **klon af databasen på 100 TB oprettes på få sekunder**
* Test af opgraderingen udføres **uden at påvirke produktionssystemet**

### 2. **Planlagte sikkerhedskopier**
* En [backupstrategi](/da/docs/backup-restore-schedules), der kører hver time, giver et gendannelsespunkt for hver time, og hver kørsel uploader kun de celler, der er ændret
* Et mislykket trin i øvelsen gentages fra en ny fork; sikkerhedskopierne er gendannelsespunkterne for produktionssystemet, ikke en optegnelse over, hvilket trin der fejlede

### 3. **Forfremmelse**
* Mislykkes opgraderingen på forken, **påvirkes produktionsmiljøet ikke**
* Lykkes den, bytter `rdc repo promote` forkens data ind under det kørende repositorys identitet og beholder de gamle data som en backupfork, så en forfremmelse af den fork ruller tilbage
* Forfremmelsen stopper begge repositories under ombytningen, og skrivninger, som produktionssystemet har modtaget efter forken, er ikke med i de forfremmede data, medmindre opgraderingen gentages på det kørende repository, eller skrivninger fryses først (`rdc repo freeze`)

## Resultat

**Sparet tid og penge:**
* En fuld kopi at øve på tog **sekunder i stedet for en sikkerhedskopiering på flere dage**; den første sikkerhedskopi på 100 TB tager stadig lige så lang tid som uploaden

**Opgradering uden risiko:**
* Fejlene blev fundet på forken først, **før produktionssystemet blev rørt**

**Kort, planlagt nedetid:**
* Den eneste afbrydelse er stoppet og ombytningen ved forfremmelsen i stedet for et vindue i weekenden
