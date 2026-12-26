---
title: Bankcontinuïteit tijdens een stroomuitval
description: Houd bankactiviteiten ook bij stroomstoringen draaiende met intercontinentale gegevensspiegeling.
category: Use Cases
tags:
  - backup
  - migration
subcategory: resilience
order: 6
language: nl
sourceHash: "deb68d9e91d5ad5a"
---

> **Als het licht uitgaat, blijft uw bedrijf draaien.**

**Let op:** Dit is een **voorbeeld van een toepassing** dat laat zien hoe Rediacc dit probleem kan oplossen. Rediacc is een startup, en deze scenario's zijn mogelijke toepassingen, geen afgeronde praktijkvoorbeelden.

**Crisisscenario:** Op 28 april 2025 trof een grootschalige stroomuitval Spanje en Portugal, na een snelle stijging van de spanning in het Spaanse net. De stroomstoring legde kritieke IT-infrastructuur plat, waardoor grote banken en technologiebedrijven de toegang tot hun systemen verloren.

## Het probleem

Het elektriciteitsnet van het Iberisch schiereiland kreeg te maken met een rampzalige kettingreactie van uitval:

* De **spanning in het net steeg** snel en was niet meer te beheersen
* Elektriciteitscentrales, de meeste in Spanje, **vielen een voor een uit het net**
* Spanje en Portugal werden **elektrisch geïsoleerd** van het Europese net

**Gevolgen voor bedrijven:**
* Datacenters in heel Spanje verloren **onmiddellijk de stroom**
* Noodaggregaten sloegen op meerdere locaties niet aan door storingen in het besturingssysteem
* Banksystemen gingen offline, waardoor transacties in het hele land onmogelijk waren

**Uitdagingen voor de IT-infrastructuur:**
* **Lokale back-upsystemen** hielpen niet, omdat ze in dezelfde getroffen regio stonden
* **Noodherstelprocedures** waren afhankelijk van lokale toegang tot fysieke servers
* **Bedrijfscontinuïteitsplannen** hielden geen rekening met een landelijke stroomuitval van meer dan 4 uur

## Gevolgen van de crisis

De verstoring van de IT-diensten had deze gevolgen:
* **Financiële transacties liepen vertraging op** in het hele land
* Kritieke bedrijfsgegevens waren urenlang onbereikbaar
* Grote e-commerceplatforms lagen volledig stil
* Klantenservicesystemen vielen in meerdere sectoren uit

## De oplossing van Rediacc

Zo zou een bank zich kunnen voorbereiden met een tweede locatie op een ander continent:

![Bankcontinuïteit tijdens een stroomuitval](/img/blackout-continuity.svg)

### 1. **Intercontinentale gegevensspiegeling**
* Kopieën van de centrale bankdatabases gaan **volgens een planning** naar datacenters in de Verenigde Staten
* Elke kopie is zo oud als de laatste uitvoering. Latere wijzigingen zitten er niet in

### 2. **Naadloze overgang van de werkzaamheden**
* Als de Spaanse servers de stroom verliezen, **start het team de kopieën** op de Amerikaanse servers en laat het domein daarnaar verwijzen
* Klanten merken een onderbreking totdat de kopieën draaien en het domein is omgezet

### 3. **Voortzetting van de dienstverlening op afstand**
* Callcenters in niet-getroffen landen zouden de gerepliceerde systemen kunnen bereiken en klanten blijven helpen
* Apps voor mobiel bankieren zouden blijven werken door verbinding te maken met de alternatieve datacenters

## Mogelijke uitkomst

**Bedrijfscontinuïteit:**
* Een bank met een kopie in een andere regio kan klanten weer bedienen terwijl de stroom ter plaatse nog uitgevallen is

**Continuïteit van de dienstverlening:**
* De bank zou transacties kunnen blijven verwerken terwijl instellingen zonder tweede regio dat niet kunnen

**Financiële bescherming:**
* De bank zou de verliezen door mislukte transacties vermijden, die oplopen met elk uur dat een betaalsysteem plat ligt
* Wijzigingen na de laatste kopie blijven op de Spaanse servers staan totdat de stroom terug is
