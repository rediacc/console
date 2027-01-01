---
title: Riskfria uppgraderingar
description: Testa databasuppgraderingar utan risk med direkta forkar, schemalagda säkerhetskopior och befordran.
category: Use Cases
tags:
  - forking
  - backup
subcategory: resilience
order: 4
language: sv
sourceHash: "723b6fe2c2aba9e6"
---

> **Testa allt. Riskera ingenting. Uppgradera med tillförsikt.**

Kort notis: Rediacc har ännu inga kunder i produktion. Det här är ett exempel på användningsfall som visar hur arkitekturen hanterar scenariot i praktiken, inte en fallstudie från en verklig driftsättning. En sådan storlek kräver en Enterprise-beställning som tillåter det: utan en sådan kan en app rymma upp till 1 TB.

**Krisscenario:** Under en databasuppgradering uppstod ett **oväntat fel** som gjorde det omöjligt att vare sig gå tillbaka till den gamla versionen eller fortsätta till den nya. Kunderna kom inte åt systemen och fler än 5 000 anställda kunde inte arbeta. Den enda utvägen var en fullständig återställning av systemet, som kostade timmar av ingenjörstid medan verksamheten låg nere.

## Problemet

Mehmet förvaltar produktionsdatabaser som hans team inte kan ta offline. I dag ska han uppgradera en **PostgreSQL-databas på 100 TB från version 13 till 14**. Hans plan:

1. **Ta en säkerhetskopia** → Men på grund av datamängden tar säkerhetskopieringen **flera dagar**
2. **Genomföra uppgraderingen i helgen** → Avdelningarna får besked om ett avbrott **lördag 01.00-05.00**

## Krisens följder

* Ett **oväntat fel** uppstår under uppgraderingen
* Databasen **kan varken gå tillbaka till den gamla versionen eller fortsätta till den nya**
* Inte ens externa supportteam kan lösa problemet

**Följder:**
* Kunderna **kommer inte åt betalnings- och ordersystemen**
* Organisationens anställda (**fler än 5 000 personer**) kan inte arbeta
* **Anseendet skadas** och klagomålen ökar

**Tillfällig lösning:**
* Den senaste säkerhetskopian läses in på **en ny server** → **Hårdvarukostnaden fördubblas**
* Data från torsdagen och fredagen finns **bara i den skarpa miljön**, så data går förlorade
* **Två databaser med olika versioner** skapas → Inkonsekvenserna ökar

## Lösningen med Rediacc

Så här förändras det med Rediacc:

![Riskfria uppgraderingar](/img/risk-free-upgrades.svg)

### 1. **Direkt kloning**
* En **klon av databasen på 100 TB skapas på några sekunder**
* Uppgraderingen testas **utan att det skarpa systemet påverkas**

### 2. **Schemalagda säkerhetskopior**
* En [strategi för säkerhetskopiering](/sv/docs/backup-restore-schedules) varje timme ger en återställningspunkt för varje timme, och varje körning laddar bara upp de celler som har ändrats
* Ett steg som misslyckas i generalrepetitionen görs om från en ny fork; säkerhetskopiorna är återställningspunkter för det skarpa systemet, inte en logg över vilket steg som misslyckades

### 3. **Befordran**
* Om uppgraderingen misslyckas på forken **påverkas inte den skarpa miljön**
* Om den lyckas byter `rdc repo promote` in forkens data under det skarpa repositoryts identitet och behåller de gamla data som en säkerhetskopiefork, så att du går tillbaka genom att befordra den forken
* Befordran stoppar båda repositoryna under bytet, och skrivningar som det skarpa systemet har gjort efter forken finns inte i de befordrade data, om inte uppgraderingen upprepas på det skarpa repositoryt eller skrivningarna fryses först (`rdc repo freeze`)

## Resultat

**Sparad tid och kostnad:**
* En fullständig kopia att öva på tog **några sekunder i stället för en säkerhetskopiering på flera dagar**; den första säkerhetskopian av 100 TB tar fortfarande lika lång tid som uppladdningen

**Riskfri uppgradering:**
* Felen hittades först på forken, **innan det skarpa systemet rördes**

**Kort, planerat driftstopp:**
* Det enda avbrottet är stoppet och bytet vid befordran, i stället för ett helgfönster
