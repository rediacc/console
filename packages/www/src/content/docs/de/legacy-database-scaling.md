---
title: Skalierung älterer Datenbanken
description: "Ältere Datenbanken ohne Migration skalieren: die Daten regelmäßig auf andere Server kopieren und Leseabfragen verteilen."
category: Use Cases
tags:
  - migration
  - forking
subcategory: scaling
order: 3
language: de
sourceHash: "2655892f756dd63a"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

> **Ihre alte Datenbank hält Sie zurück. Befreien Sie sich, ohne es zu zerstören.**

**Hinweis:** Dies ist ein **Anwendungsbeispiel**, das zeigt, wie Rediacc dieses Problem lösen kann. Rediacc ist ein Startup, und diese Szenarien sind mögliche Anwendungen, keine abgeschlossenen Fallstudien.

**Krisenszenario:** Trotz der zehnfachen Skalierung der Server mit Kubernetes verbesserte sich die Leistung nur um das Zweifache. Kunden beklagten sich über langsame Abfragezeiten, steigende Kosten ohne zufriedenstellende Ergebnisse und eine gefährdete Reputation.

## Das Problem

Die Dienste des Unternehmens in der Cloud-Umgebung hatten **Schwierigkeiten, darauf zu reagieren**. Als Lösung bietet das Software-Team: 
* **Horizontale Skalierung mit Kubernetes** durchgeführt und **die Anzahl der Server um das Zehnfache erhöht** 
* Allerdings verbesserte sich die Leistung **nur 2 Mal**

**Engpasserkennung:** 
* Es wurde davon ausgegangen, dass die Ursache des Problems eine **ältere Datenbank war, die nicht skaliert werden kann** 
* Die Datenbank konnte nicht wie in modernen Architekturen verteilt arbeiten

**Dilemma:** 
* Die Migration zu einer modernen Datenbank **könnte Jahre dauern** → Es erforderte ein Umschreiben des Codes, eine Datenmigration und Testprozesse 
* Kosten und Zeitverlust waren inakzeptabel

## Krisenauswirkungen

* Kunden beschweren sich wegen **langsamer Abfragezeiten** 
* Serverkosten steigen, aber **Leistung ist nicht zufriedenstellend** 
* Das Risiko eines **Reputationsverlusts** steigt in einem wettbewerbsintensiven Markt

## Rediacc-Lösung

Systemingenieur Yüksel nutzt die Cross-Backup-Funktion von Rediacc:

![Legacy-DB-Skalierung](/img/legacy-scaling.svg)

### 1. **Regelmäßige Datenkopien**
* Änderungen in der Legacy-Datenbank wurden **in 10-15-Minuten-Intervallen** auf andere Server übertragen. 
* **Nur geänderte Daten** werden übertragen, nicht die ganze Datenbank

### 2. **Abfrageverteilung** 
* Leseabfragen wurden **auf mehrere Maschinen verteilt**. In einem Cluster verteilt Rediacc sie. Bei einzelnen Servern muss die App sie selbst dorthin schicken
* Schreibvorgänge wurden **in der Hauptdatenbank** gespeichert, um die Konsistenz sicherzustellen

### 3. **Kostengünstige Skalierung** 
* Die alte Datenbank wurde **ohne Änderungen** mit zusätzlichen Servern unterstützt
* Keine Notwendigkeit für die Anschaffung neuer Hardware → **Cloud-Server wurden stundenweise angemietet** zur Kostenoptimierung

## Ergebnis

**Leistungssteigerung:** 
* Leseabfragen verteilen sich auf mehrere Server, die Hauptdatenbank muss also weniger beantworten
* Weitere Server für Leseabfragen lassen sich bei Bedarf hinzufügen

**Kostenkontrolle:** 
* Das Altsystem musste nicht neu geschrieben werden → **Finanzielle Ressourcen blieben erhalten**

**Zeitgewinn:** 
* Weder eine Neuentwicklung noch der Umzug auf eine andere Datenbank ist nötig
* Die Kopien sind bis zu 15 Minuten alt. Das passt für Berichte und Suchen, nicht für Abfragen, die den neuesten Stand brauchen
