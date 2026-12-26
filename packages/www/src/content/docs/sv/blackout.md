---
title: Bankverksamhet som fortsätter vid strömavbrott
description: Håll bankverksamheten igång vid strömavbrott med spegling av data mellan kontinenter.
category: Use Cases
tags:
  - backup
  - migration
subcategory: resilience
order: 6
language: sv
sourceHash: "deb68d9e91d5ad5a"
---

> **När ljuset slocknar fortsätter din verksamhet.**

**Obs:** Det här är ett **exempel på användningsfall** som visar hur Rediacc kan lösa problemet. Rediacc är ett nystartat företag, och scenarierna är möjliga tillämpningar, inte genomförda fallstudier.

**Krisscenario:** Den 28 april 2025 drabbades Spanien och Portugal av ett stort strömavbrott efter att spänningen snabbt hade stigit i det spanska elnätet. Avbrottet slog ut kritisk IT-infrastruktur, och stora banker och teknikföretag förlorade åtkomsten till sina system.

## Problemet

Det iberiska elnätet drabbades av en katastrofal kedja av fel:

* **Spänningen i elnätet steg** snabbt och okontrollerat
* Kraftverk, de flesta i Spanien, **kopplades bort ett efter ett**
* Spanien och Portugal blev **elektriskt isolerade** från det europeiska nätet

**Följder för företagen:**
* Datacenter i hela Spanien fick **omedelbart strömbortfall**
* Reservaggregat startade inte på flera platser på grund av fel i styrsystemen
* Banksystem gick ned och stoppade transaktioner i hela landet

**Utmaningar för IT-infrastrukturen:**
* **Lokala system för säkerhetskopiering** var verkningslösa eftersom de fanns i samma drabbade region
* **Rutiner för nödåterställning** förutsatte lokal åtkomst till fysiska servrar
* **Kontinuitetsplaner** räknade inte med ett landsomfattande strömavbrott som varade längre än 4 timmar

## Krisens följder

Störningen i IT-tjänsterna ledde till att:
* **Finansiella transaktioner fördröjdes** i hela landet
* Verksamhetskritiska data var oåtkomliga i timmar
* Stora e-handelsplattformar låg helt nere
* Kundtjänstsystem slutade fungera i flera branscher

## Lösningen med Rediacc

Så här skulle en bank kunna förbereda sig med en andra anläggning på en annan kontinent:

![Bankverksamhet vid strömavbrott](/img/blackout-continuity.svg)

### 1. **Spegling av data mellan kontinenter**
* Kopior av bankens kärndatabaser skickas till datacenter i USA **enligt ett schema**
* Varje kopia är så gammal som sin senaste körning. Senare ändringar finns inte i den

### 2. **Smidig övergång i driften**
* När de spanska servrarna förlorar strömmen **startar teamet kopiorna** på servrarna i USA och pekar domänen dit
* Kunderna märker ett avbrott tills kopiorna körs och domänen har bytts

### 3. **Fortsatta tjänster på distans**
* Callcenter i opåverkade länder kan nå de replikerade systemen och fortsätta att hjälpa kunderna
* Appar för mobilbanken fortsätter att fungera genom att ansluta till de alternativa datacentren

## Möjligt resultat

**Kontinuitet i verksamheten:**
* En bank med en kopia i en annan region kan betjäna kunderna igen medan strömmen fortfarande är borta lokalt

**Kontinuitet i tjänsterna:**
* Den kan fortsätta att hantera transaktioner medan institut utan en andra region inte kan det

**Ekonomiskt skydd:**
* Den slipper de förluster från misslyckade transaktioner som uppstår för varje timme ett betalsystem ligger nere
* Ändringar som gjorts efter den senaste kopian ligger kvar på de spanska servrarna tills strömmen är tillbaka

