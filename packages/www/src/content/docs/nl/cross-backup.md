---
title: Strategie voor kruislingse back-ups
description: "Uw back-up faalt op het moment dat de machine faalt. Rediacc repliceert snapshots naar een aparte machine, zodat één schijfstoring niet alles meeneemt."
category: Use Cases
tags:
  - backup
  - migration
subcategory: resilience
order: 5
language: nl
sourceHash: "f117f85c835ef55c"
---

> **Als het noodlot toeslaat, overleven uw gegevens dat? Bewaar een kopie op een andere machine.**

**Let op:** dit is een **voorbeeld van een toepassing** dat laat zien hoe Rediacc dit probleem kan aanpakken. Deze scenario's zijn mogelijke toepassingen en geen afgeronde praktijkvoorbeelden.

**Crisisscenario:** een telefoontje van een klant brengt de storing aan het licht: een **schijfstoring**. De laatste back-up van de externe back-upserver was **3 weken oud**. Weken aan gegevens zijn weg.

## Het probleem

De enige back-up bewaren op dezelfde machine als de gegevens die hij beschermt, is geen strategie. Eén gebeurtenis kan beide vernietigen:
* Hardwarestoringen
* Cyberaanvallen
* Fysieke rampen zoals oorlog, aardbeving, brand, overstroming
* Een fout die de hele machine wist

**Op zoek naar een oplossing:**
* Er wordt besloten om 20 TB aan gegevens op **een externe server** te back-uppen
* Een volledige kopie met traditionele methoden duurt echter **2 weken** en vult de verbinding

## Gevolgen van de crisis

Na een telefoontje van een klant:
* Men merkt dat **diensten niet werken**
* Er wordt een **schijfstoring** vastgesteld
* Bij controle van de externe back-upserver blijkt dat **de laatste back-up 3 weken geleden is gemaakt**

**Resultaten:**
* Pogingen om de schijf handmatig te herstellen **mislukken**
* Door 3 weken gegevensverlies worden **klantcontracten opgezegd**
* De **reputatie van de organisatie wordt ernstig geschaad**

## De oplossing van Rediacc

![Strategie voor kruislingse back-ups](/img/cross-backup.svg)

### 1. **Eerste back-up**
* De eerste keer dat 20 TB aan gegevens naar een externe server wordt overgezet, duurt dat 2 weken

### 2. **Kruislingse back-ups per uur**
* Elk uur wordt de kopie op de andere machine **bijgewerkt**, maar **alleen de gewijzigde gegevens** worden overgezet

### 3. **Voorbereiding op rampscenario's**
* Gegevens kunnen zelfs naar servers op **een ander continent** worden geback-upt
* Als de hoofdmachine uitvalt, kan de kopie van de laatste uurlijkse uitvoering op de andere machine worden gestart

## Resultaat

**Tijdsbesparing:**
* Na de eerste overdracht stuurt elke uitvoering **alleen de gewijzigde gegevens**, niet opnieuw de 20 TB
* Bij een storing kunnen de wijzigingen sinds de laatste uitvoering verloren gaan, **maximaal 1 uur** als de uitvoeringen op tijd klaar zijn

**Kostenverlaging:**
* Elke uurlijkse uitvoering gebruikt alleen de bandbreedte die de wijzigingen nodig hebben

**Bedrijfscontinuïteit:**
* Als de hoofdserver uitvalt, start de kopie op de tweede server. Hoelang dat duurt, hangt af van de applicatie
