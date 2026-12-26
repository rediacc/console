---
title: "Backups, die nur Geändertes kopieren"
description: "Sichern Sie eine große Datenbank jeden Tag und speichern Sie nur die Daten, die sich seit dem letzten Lauf geändert haben."
category: Use Cases
tags:
  - backup
  - storage
subcategory: resilience
order: 7
language: de
sourceHash: "c81d9aebd85c1470"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

> **Jeden Tag sichern, nur Geändertes kopieren.**

**Hinweis:** Dies ist ein **Anwendungsbeispiel**, das zeigt, wie Rediacc eine große Datenbank sichert. Wir sind ein Startup ohne zahlende Kunden, daher handelt es sich um ein Szenario, für das wir das Produkt entworfen haben, nicht um eine fertige Fallstudie. Eine solche Größe braucht eine Enterprise-Bestellung, die sie erlaubt: Ohne diese kann eine App bis zu 1 TB fassen.

## Das Problem

Mehmet leitet DevOps in einem E-Commerce-Unternehmen. Das Team erstellt jeden Tag eine **Vollkopie** der 10-TB-Datenbank.

**Wo der alte Ansatz scheitert:**
* Jede Vollkopie liest, sendet und speichert **alle 10 TB erneut**
* Der Speicher füllt sich, obwohl sich von Tag zu Tag wenig ändert
* Eine Kopie dauert Stunden und reicht in die Arbeitszeit hinein

## Krisenauswirkungen

* Die Speicherkosten wurden für das IT-Budget **untragbar** 
* Die Backup-Fenster haben die verfügbare Wartungszeit überschritten 
* Die Systemleistung wurde während Sicherungsvorgängen beeinträchtigt 
* Das Risiko eines Datenverlusts ist aufgrund unvollständiger Backups erhöht

## Rediacc-Lösung

Mehmet fand Rediacc. Damit:

![Backup-Diagramm](/img/backup-optimization.svg)

### Intelligente Backup-Technologie 
* Jedes Backup lässt sich wie ein **vollständiges Backup** wiederherstellen, aber nur **geänderte Daten** werden physisch gespeichert
* Wenn es beispielsweise **durchschnittliche tägliche Änderungen von 100 GB** in einer 10-TB-Datenbank gibt, zeichnet das System **nur diese 100 GB auf** 
* Jeder Snapshot lässt sich **direkt wiederherstellen**, ohne eine Kette von Inkrementen. In Rediacc gespeicherte Secrets kommen dabei nicht zurück und werden neu gesetzt mit `rdc repo secret set`

### Hauptvorteile

**1. Kosteneinsparungen** 
* Bei täglich **100 GB** Änderungen kommen in einem Monat täglicher Backups **etwa 3 TB** zu den ersten 10 TB hinzu, statt **300 TB** an täglichen Vollkopien

**2. Funktioniert mit jedem Stack**
* Rediacc sichert die gesamte Festplatte eines Repositorys und funktioniert daher mit jeder Datenbank, die dort läuft, zum Beispiel **MySQL, PostgreSQL, MongoDB** oder SQL Server
* Es ist kein **separates Know-how** für verschiedene Systeme erforderlich

**3. Schnellere Zyklen, weniger Hardware**
* Spätere Backups laden nur das Geänderte hoch und dauern deshalb kürzer als das erste
* In diesem Beispiel kopiert jedes spätere Backup **99 % weniger Daten** als eine Vollkopie (100 GB statt 10 TB)

## Ergebnis

Mit Rediacc hat das Team:
* Belegt in diesem Beispiel nach einem Monat **etwa 13 TB** statt 300 TB
* Standardisierte Sicherungs- und Wiederherstellungsprozesse 
* Erfüllt alle Anforderungen mit **einer einzigen Lösung** für verschiedene Datenbanksysteme
