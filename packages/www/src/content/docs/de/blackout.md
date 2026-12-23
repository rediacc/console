---
title: Bankkontinuität während eines Stromausfalls
description: >-
  Halten Sie den Bankbetrieb auch bei Stromausfällen mit interkontinentaler
  Datenspiegelung aufrecht.
category: Use Cases
tags:
  - backup
  - migration
subcategory: resilience
order: 6
language: de
sourceHash: "f82c6ac1acdcbd91"
sourceCommit: "b8e332b73573133a282b5c508bc049af1fbeb581"
---

> **Wenn das Licht ausgeht, läuft Ihr Geschäft weiter.**

**Hinweis:** Dies ist ein **Anwendungsbeispiel**, das zeigt, wie Rediacc dieses Problem lösen kann. Als Startup stellen diese Szenarien potenzielle Anwendungen und keine abgeschlossenen Fallstudien dar.

**Krisenszenario:** Am 28. April 2025 kam es in Spanien und Portugal zu einem massiven Stromausfall, der durch eine beschädigte Übertragungsleitung in Frankreich ausgelöst wurde. Durch den Stromausfall kam es zu einem Ausfall kritischer IT-Infrastrukturen, wodurch große Banken und Technologieunternehmen den Zugriff auf ihre Systeme verloren.

## Das Problem

Das iberische Stromnetz war mit einer katastrophalen Ausfallkaskade konfrontiert:

* Ein **Brand im Südwesten Frankreichs** beschädigte eine wichtige Übertragungsleitung 
* Der Schaden verursachte eine **plötzliche Unterbrechung** der grenzüberschreitenden Verbindungsleitungen 
* Spanien und Portugal wurden vom europäischen Stromnetz **elektrisch isoliert**

**Auswirkungen auf Unternehmen:** 
* Rechenzentren in ganz Spanien erlitten **sofortigen Stromausfall** 
* An mehreren Standorten konnten die Backup-Generatoren aufgrund von Fehlern im Steuerungssystem nicht aktiviert werden 
* Bankensysteme gingen offline und verhinderten Transaktionen im ganzen Land

**Herausforderungen für die IT-Infrastruktur:** 
* **Lokale Backup-Systeme** waren wirkungslos, da sie sich in derselben betroffenen Region befanden 
* **Notfallwiederherstellungsverfahren** beruhten auf lokalem Zugriff auf physische Server 
* **Business-Continuity-Pläne** berücksichtigten keinen landesweiten Stromausfall von mehr als 4 Stunden

## Krisenauswirkungen

Die Störung des IT-Dienstes führte zu Folgendem: 
* **Finanztransaktionen verzögerten sich** im ganzen Land
* Kritische Geschäftsdaten waren stundenlang nicht erreichbar
* Große E-Commerce-Plattformen erleben eine vollständige Schließung 
* Kundendienstsysteme versagen in mehreren Branchen

## Rediacc-Lösung

So könnte sich eine Bank mit einem zweiten Standort auf einem anderen Kontinent vorbereiten:

![Banking Continuity During Blackout](/img/blackout-continuity.svg)

### 1. **Interkontinentale Datenspiegelung** 
* Kopien der zentralen Bankdatenbanken gehen **nach Zeitplan** an Rechenzentren in den USA
* Jede Kopie ist so alt wie ihr letzter Lauf. Spätere Änderungen fehlen darin

### 2. **Nahtloser Betriebsübergang** 
* Verlieren die spanischen Server den Strom, **startet das Team die Kopien** auf den US-Servern und richtet die Domain dorthin
* Kunden sehen eine Unterbrechung, bis die Kopien laufen und die Domain umgestellt ist

### 3. **Fortsetzung des Remote-Service** 
* Callcenter in nicht betroffenen Ländern könnten die replizierten Systeme erreichen und den Kundensupport weiter aufrechterhalten 
* Mobile-Banking-Apps blieben funktionsfähig, indem sie sich mit den alternativen Rechenzentren verbinden

## Mögliches Ergebnis

**Geschäftskontinuität:** 
* Eine Bank mit einer Kopie in einer anderen Region kann ihre Kunden wieder bedienen, während vor Ort noch der Strom fehlt

**Kontinuität des Service:** 
* Sie könnte weiterhin Transaktionen verarbeiten, während Institute ohne zweite Region dazu nicht in der Lage wären

**Finanzielle Absicherung:** 
* Es würden die Verluste durch Transaktionsausfälle vermieden, die für jede Stunde anfallen, in der ein Zahlungssystem ausfällt
* Änderungen nach der letzten Kopie bleiben auf den spanischen Servern, bis der Strom zurück ist

