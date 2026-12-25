---
title: Dynamisk skalering af ressourcer
description: Byg en cloudarkitektur med ubegrænset fleksibilitet til AI-træning og dynamiske workloads.
category: Use Cases
tags:
  - storage
  - operations
subcategory: scaling
order: 1
language: da
sourceHash: "ba3896538af7b133"
---

> **Er din cloudarkitektur stiv? Byg med ubegrænset fleksibilitet.**

**Bemærk:** Dette er et **eksempel på en anvendelse**, der viser, hvordan Rediacc kan løse dette problem. Rediacc er en startup, og scenarierne viser mulige anvendelser, ikke gennemførte casestudier.

**Krisescenarie:** Træningstiden for AI **blev 2-3 gange længere**, hvilket forsinkede projekter. Ingeniørerne mistede meget produktivitet, mens de ventede på ressourcer, og organisationens konkurrencefordel var truet.

## Problemet

Organisationens softwareingeniører har ydelsesproblemer med de **lokale** servere, der bruges til **træning af AI-modeller**:
* I **kontortiden** (kl. 08.00-17.00) når serverforespørgslerne 99 % af kapaciteten
* Træningen kræver meget regnekraft, og hardwaren **slår ikke til**

**Søgen efter en løsning:**
* Udgiften til en serveropgradering **anses ikke for passende**, fordi serverne kun bruges **6-7 timer om dagen**
* Migrering til skyen overvejes, men **omkostningen ved dataoverførsel** og **vanskeligheder med synkronisering** står i vejen

## Krisens konsekvenser

* Træningstiden for AI **bliver 2-3 gange længere**, og projekter forsinkes
* Ingeniørerne **mister produktivitet**, mens de venter på ressourcer
* Organisationen risikerer **gradvist at miste sin konkurrencefordel**

## Rediaccs løsning

Systemingeniør Yüksel udvikler **en hybridmodel** med Rediacc:

![Skalering i hybridcloud](/img/hybrid-cloud-scaling.svg)

### 1. **Øjeblikkelig migrering til skyen**
* I kontortiden klones de lokale tjenester til skyen **med alle data og konfigurationer**

### 2. **Dynamisk skalering**
* Servere i skyen lejes **i det omfang, der er brug for til AI-træningen**
* Regnekraften vokser med antallet af lejede servere

### 3. **Synkronisering om natten**
* Når arbejdsdagen slutter, **henter teamet cloudkopien tilbage** til det lokale miljø
* Ingeniører, der arbejder om natten, fortsætter arbejdet med **opdaterede data**

## Resultat

**Besparelse:**
* Cloudservere lejes **pr. time**, kun mens der er brug for dem
* Behovet for at opgradere de lokale servere **forsvandt**

**Højere ydeevne:**
* Træningen kører på lejede servere og venter ikke længere på de lokale
* Ingeniørerne venter ikke længere på en ledig server i kontortiden

**Fleksibelt arbejde:**
* Den hentede kopi erstatter den lokale, så der arbejdes på **én side ad gangen**
* Natholdet arbejder med **tilstanden fra den seneste hentning**
