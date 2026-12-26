---
title: Skalering af ældre databaser
description: "Skaler ældre databaser uden migrering ved regelmæssigt at kopiere dataene til andre servere og fordele læseforespørgslerne."
category: Use Cases
tags:
  - migration
  - forking
subcategory: scaling
order: 3
language: da
sourceHash: "2655892f756dd63a"
---

> **Din gamle database holder dig tilbage. Bryd fri uden at bryde den ned.**

**Bemærk:** Dette er et **eksempel på en anvendelse**, der viser, hvordan Rediacc kan løse dette problem. Rediacc er en startup, og scenarierne viser mulige anvendelser, ikke gennemførte casestudier.

**Krisescenarie:** Selvom der kom 10 gange så mange servere med Kubernetes, blev ydeevnen kun 2 gange bedre. Kunderne klagede over langsomme forespørgsler, omkostningerne steg uden tilfredsstillende resultater, og omdømmet var i fare.

## Problemet

Organisationens tjenester i cloudmiljøet **havde svært ved at svare**. Som løsning gjorde softwareteamet følgende:
* Gennemførte **horisontal skalering med Kubernetes** og **øgede antallet af servere til 10 gange så mange**
* Fik **kun 2 gange så god** ydeevne

**Identifikation af flaskehalsen:**
* Man fandt ud af, at kilden til problemet var en **ældre database, der ikke kan skaleres**
* Databasen kunne ikke arbejde distribueret, som moderne arkitekturer gør

**Dilemmaet:**
* At migrere til en moderne database **kunne tage år** → Det krævede omskrivning af kode, datamigrering og testforløb
* Omkostningerne og tidstabet var uacceptable

## Krisens konsekvenser

* Kunderne klager over **langsomme forespørgsler**
* Serveromkostningerne stiger, men **ydeevnen er ikke tilfredsstillende**
* Risikoen for **tab af omdømme** vokser på et konkurrencepræget marked

## Rediaccs løsning

Systemingeniør Yüksel bruger Rediaccs funktion til krydsbackup:

![Skalering af ældre database](/img/legacy-scaling.svg)

### 1. **Regelmæssige datakopier**
* Ændringer i den ældre database blev overført til andre servere **med 10-15 minutters mellemrum**
* **Kun ændrede data** overføres, ikke hele databasen

### 2. **Fordeling af forespørgsler**
* Læseforespørgsler blev **fordelt på flere maskiner**. I en klynge fordeler Rediacc dem. På enkeltstående servere skal appen sende dem derhen
* Skrivninger blev **holdt i hoveddatabasen** for at sikre konsistens

### 3. **Skalering med lave omkostninger**
* Den ældre database blev understøttet med ekstra servere **uden at blive ændret**
* Der var ikke behov for at købe ny hardware → **Cloudservere blev lejet på timebasis** for at optimere omkostningerne

## Resultat

**Højere ydeevne:**
* Læseforespørgslerne fordeles på flere servere, så hoveddatabasen har færre at besvare
* Der kan tilføjes flere servere til læseforespørgsler efter behov

**Styr på omkostningerne:**
* Det ældre system behøvede ikke at blive omskrevet → **De økonomiske ressourcer blev bevaret**

**Tidsgevinst:**
* Der er hverken behov for en omskrivning eller et skift til en anden database
* Kopierne er op til 15 minutter gamle. Det passer til rapporter og søgninger, ikke til forespørgsler, der skal bruge de nyeste data
