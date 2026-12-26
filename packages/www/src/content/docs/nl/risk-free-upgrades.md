---
title: Upgrades zonder risico
description: Test upgrades van databases zonder risico met directe forks, geplande back-ups en promoveren.
category: Use Cases
tags:
  - forking
  - backup
subcategory: resilience
order: 4
language: nl
sourceHash: "723b6fe2c2aba9e6"
---

> **Test alles. Riskeer niets. Upgrade met vertrouwen.**

Even vooraf: Rediacc heeft nog geen klanten in productie. Dit is een voorbeeld van een toepassing dat laat zien hoe de architectuur dit scenario in de praktijk aanpakt, geen praktijkvoorbeeld van een echte deployment. Voor zo'n omvang is een Enterprise-bestelling nodig die dat toestaat: zonder die kan een app tot 1 TB bevatten.

**Crisisscenario:** tijdens een upgrade van een database trad een **onverwachte fout** op, waardoor zowel teruggaan naar de oude versie als doorgaan naar de nieuwe onmogelijk was. Klanten konden niet bij de systemen en meer dan 5.000 medewerkers konden niet werken. De enige uitweg was een volledig herstel van het systeem, wat uren werk van ontwikkelaars kostte terwijl het bedrijf offline was.

## Het probleem

Mehmet beheert productiedatabases die zijn team niet offline mag halen. Vandaag upgradet hij een **PostgreSQL-database van 100 TB van versie 13 naar 14**. Zijn plan:

1. **Een back-up maken** → Door de hoeveelheid gegevens duurt een back-up echter **meerdere dagen**
2. **De upgrade in het weekend uitvoeren** → Afdelingen krijgen bericht dat de systemen niet beschikbaar zijn op **zaterdag van 01:00 tot 05:00**

## Gevolgen van de crisis

* Tijdens de upgrade treedt een **onverwachte fout** op
* De database **kan niet terug naar de oude versie en niet door naar de nieuwe versie**
* Ook externe supportteams kunnen het probleem niet oplossen

**Gevolgen:**
* Klanten **kunnen niet bij de betaal- en bestelsystemen**
* Medewerkers van de organisatie (**meer dan 5.000 mensen**) kunnen niet werken
* **Reputatieschade** en steeds meer klachten

**Tijdelijke oplossing:**
* De laatste back-up wordt op **een nieuwe server** teruggezet → **De hardwarekosten verdubbelen**
* De gegevens van donderdag en vrijdag staan **alleen in de live omgeving**, dus er gaan gegevens verloren
* Er ontstaan **twee databases met verschillende versies** → De inconsistenties nemen toe

## De oplossing van Rediacc

Dit verandert met Rediacc:

![Upgrades zonder risico](/img/risk-free-upgrades.svg)

### 1. **Direct klonen**
* Een **kloon van de database van 100 TB wordt binnen seconden gemaakt**
* Upgradetests worden uitgevoerd **zonder het live systeem te raken**

### 2. **Geplande back-ups**
* Een [back-upstrategie](/nl/docs/backup-restore-schedules) per uur bewaart voor elk uur een herstelpunt, en elke uitvoering uploadt alleen de cellen die zijn veranderd
* Een mislukte stap in de proefronde wordt herhaald vanuit een nieuwe fork; de back-ups zijn de herstelpunten voor het live systeem, geen verslag van welke stap is mislukt

### 3. **Promote**
* Als de upgrade op de fork mislukt, **blijft de live omgeving onaangetast**
* Als de upgrade slaagt, zet `rdc repo promote` de gegevens van de fork onder de identiteit van de live repository en bewaart het de oude gegevens als back-upfork, zodat het promoveren van die fork alles terugdraait
* Het promoveren stopt beide repository's voor de wissel, en wat het live systeem na de fork heeft geschreven, zit niet in de gepromote gegevens, tenzij u de upgrade op de live repository herhaalt of eerst de schrijfacties bevriest (`rdc repo freeze`)

## Resultaat

**Besparing van tijd en kosten:**
* Een volledige kopie om op te oefenen kostte **seconden in plaats van een back-up van meerdere dagen**; de eerste back-up van 100 TB duurt nog steeds zo lang als het uploaden

**Upgrade zonder risico:**
* Fouten werden eerst op de fork gevonden, **voordat het live systeem werd aangeraakt**

**Korte, geplande downtime:**
* De enige onderbreking is het stoppen en wisselen bij het promoveren, in plaats van een heel weekendvenster
