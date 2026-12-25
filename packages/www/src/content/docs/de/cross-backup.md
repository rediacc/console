---
title: Cross-Backup-Strategie
description: "Ihr Backup ist nur so sicher wie die Maschine, auf der es läuft. Rediacc repliziert Snapshots auf einer separaten Maschine – so dass ein Laufwerksausfall nicht alles mitreißt."
category: Use Cases
tags:
  - backup
  - migration
subcategory: resilience
order: 5
language: de
sourceHash: "f117f85c835ef55c"
sourceCommit: "080291626bc44ee7bc452f029b614dfd5c6ca319"
---

> **Überstehen Ihre Daten den Ernstfall? Halten Sie eine Kopie auf einer anderen Maschine.**

**Hinweis:** Dies ist ein **Anwendungsbeispiel**, das zeigt, wie Rediacc dieses Problem lösen kann. Diese Szenarien sind potenzielle Anwendungen, keine abgeschlossenen Fallstudien.

**Krisenszenario:** Ein Kundenanruf offenbart das Problem: **Festplattenfehler**. Das letzte Backup auf dem Remote-Backup-Server ist **3 Wochen alt**. Wochen an Daten, verloren.

## Das Problem

Das einzige Backup auf derselben Maschine wie die zu schützenden Daten zu speichern, ist keine Strategie. Ein einziges Ereignis kann beides zerstören:
* Hardwarefehler
* Cyberangriffe
* Physische Katastrophen wie Krieg, Erdbeben, Feuer, Überschwemmung
* Ein Fehler, der die ganze Maschine löscht

**Nach einer Lösung suchen:**
* Man entschließt sich, 20 TB Daten auf **einen Remote-Server** zu sichern.
* Eine Vollkopie mit herkömmlichen Methoden dauert jedoch **2 Wochen** und lastet die Leitung aus

## Krisenauswirkungen

Nach einem Kundenanruf:
* Es wird festgestellt, dass **Dienste nicht funktionieren**
* Es wird ein **Festplattenfehler** erkannt
* Bei der Überprüfung des Remote-Backup-Servers wird klar, dass **das letzte Backup vor 3 Wochen erstellt wurde**

**Ergebnisse:**
* Manuelle Wiederherstellungsversuche der Festplatte schlagen **fehl**
* Aufgrund von 3 Wochen Datenverlust werden **Kundenverträge gekündigt**
* Der **Ruf des Unternehmens ist ernsthaft geschädigt**

## Rediacc-Lösung

![Cross Backup Strategy](/img/cross-backup.svg)

### 1. **Erstes Backup**
* Die erste Übertragung von 20 TB Daten auf einen Remote-Server dauert 2 Wochen

### 2. **Stündliche Cross-Backups**
* Stündlich wird die Kopie auf der anderen Maschine **auf den aktuellen Stand** gebracht, es werden jedoch **nur geänderte Daten** übertragen

### 3. **Vorbereitung auf Katastrophenszenarien**
* Daten können sogar auf **interkontinentalen** Servern gesichert werden
* Fällt die Hauptmaschine aus, lässt sich die Kopie des letzten stündlichen Laufs auf der anderen Maschine starten

## Ergebnis

**Zeitersparnis:**
* Nach der ersten Übertragung sendet jeder Lauf **nur die geänderten Daten**, nicht erneut die 20 TB
* Ein Ausfall kann die Änderungen seit dem letzten Lauf kosten, **bis zu 1 Stunde**, wenn die Läufe rechtzeitig fertig werden

**Kostenoptimierung:**
* Jeder stündliche Lauf braucht nur die Bandbreite für seine Änderungen

**Ununterbrochene Geschäftskontinuität:**
* Fällt der Hauptserver aus, startet die Kopie auf dem zweiten Server. Wie lange das dauert, hängt von der Anwendung ab
