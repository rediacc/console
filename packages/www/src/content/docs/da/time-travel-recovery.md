---
title: "Gendannelse tilbage i tiden"
description: "Gendan data, der blev slettet for uger siden, fra snapshots af repositoryet, også når de almindelige sikkerhedskopier ikke længere går så langt tilbage."
category: Use Cases
tags:
  - backup
  - storage
subcategory: resilience
order: 2
language: da
sourceHash: "e627d20115d988d3"
---

> **Når andre mister data for altid, kan du rejse tilbage i tiden.**

**Bemærk:** Dette er et **anvendelseseksempel**, der viser, hvordan Rediacc håndterer den slags problemer. Rediacc er en startup. Det er realistiske scenarier, som produktet er bygget til, ikke gennemførte casestudier.

**Krisescenarie:** En nyansat har **ved en fejl slettet** vigtige rækker i din produktionsdatabase for 3 uger siden. Dit backupsystem gemmer kun 2 ugers historik. Med en almindelig opsætning er de data væk.

## Problemet

Mehmet driver databasen for en stor e-handelsplatform. En morgen begynder kunderne at klage over, at tidligere ordrer **ikke længere kan ses**. Han undersøger sagen. En nyansat ingeniør havde **ved en fejl slettet** vigtige rækker i produktionsdatabasen for 3 uger siden, fordi vedkommende **oprettede forbindelse til produktionsdatabasen i stedet for testmiljøet**. Den klassiske fejl. Enhver DBA har enten selv begået den eller set en nyansat gøre det.

**Det eksisterende backupsystem:**
* Der tages fulde sikkerhedskopier en gang om ugen
* **Inkrementelle sikkerhedskopier** registreres dagligt

**Dilemmaet:** sletningen skete **før den ældste sikkerhedskopi, der stadig opbevares**, så de tabte data findes ikke i nogen backupfil. De daglige sikkerhedskopier indeholder **kun ændringerne fra de seneste 2 uger**, så **de slettede rækker kan ikke gendannes**.

## Krisens konsekvenser

På grund af de tabte data:
* Virksomheden **kan ikke behandle kundernes anmodninger om tilbagebetaling**
* Der opstår uoverensstemmelser i betalingssystemet
* Klagerne spreder sig hurtigt på sociale medier

**Resultater:**
* Kundesupportteamet er under **hårdt pres**
* Organisationens omdømme **lider hurtigt skade**
* Manuel datagendannelse får kun **en del af dataene** tilbage

**Yderligere udfordring:**
* For at spare lageromkostninger gemmer organisationen **kun de seneste 2 ugers sikkerhedskopier**
* De slettede data findes ikke i de **seneste sikkerhedskopier**

## Løsningen med Rediacc

Her er den tidsmaskine, Mehmet bygger med Rediacc:

![Gendannelse tilbage i tiden](/img/time-travel-recovery.svg)

### 1. **Snapshots**
* En backupstrategi tager et snapshot af repositoryet hver time, og en opbevaringspolitik beholder snapshottene i mere end 3 uger
* Disse snapshots dækker også øjeblikkene lige før dataene blev slettet

### 2. **Tilbage i tiden**
* Mehmet vælger et tidspunkt lige før sletningen med `rdc backup restore --at`
* Snapshottet fra 3 uger siden gendannes under et nyt navn ved siden af produktionsdatabasen. Hvor lang tid det tager, afhænger af størrelsen

### 3. **Fuld gendannelse**
* Den gendannede kopi indeholder stadig de slettede rækker. Mehmet kopierer dem tilbage i produktionsdatabasen
* En gendannelse bringer ikke de hemmeligheder tilbage, der er gemt i Rediacc. Mehmet angiver igen dem, kopien har brug for, med `rdc repo secret set`

## Resultat

* De slettede rækker er **tilbage i produktionsdatabasen**
* Produktionsdatabasen **blev ved med at køre** under gendannelsen
* Hvert af de timevise snapshots gemte **kun de data, der var ændret**
