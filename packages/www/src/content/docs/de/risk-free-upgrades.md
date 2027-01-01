---
title: Risikofreie Upgrades
description: "Testen Sie Datenbank-Upgrades ohne Risiko mit Instant-Forks, geplanten Backups und einem Promote."
category: Use Cases
tags:
  - forking
  - backup
subcategory: resilience
order: 4
language: de
sourceHash: "723b6fe2c2aba9e6"
sourceCommit: "b8478c7ce6539c18f938db5312fe5a9b54b45ea7"
---

> **Alles testen. Nichts riskieren. Upgraden Sie mit Zuversicht.**

Kurzer Hinweis: Rediacc hat derzeit keine produktiven Kunden. Dies ist ein Anwendungsbeispiel, das zeigt, wie die Architektur dieses Szenario in der Praxis bewältigt, keine Fallstudie einer echten Bereitstellung. Eine solche Größe braucht eine Enterprise-Bestellung, die sie erlaubt: Ohne diese kann eine App bis zu 1 TB fassen.

**Krisenszenario:** Während eines Datenbank-Upgrades tritt ein **unerwarteter Fehler** auf, der sowohl das Zurücksetzen auf die alte Version als auch den Übergang zur neuen Version verhindert. Kunden können nicht auf Systeme zugreifen, und 5000+ Mitarbeiter können nicht arbeiten. Die einzige Lösung ist eine vollständige Systemwiederherstellung, die Stunden Engineerzeit kostet, während das Geschäft offline ist.

## Das Problem

Mehmet verwaltet Produktionsdatenbanken, die sein Team sich nicht leisten kann, offline zu nehmen. Heute führt er ein Upgrade einer **100 TB großen PostgreSQL-Datenbank von Version 13 auf 14** durch. Sein Plan:

1. **Ein Backup erstellen** → Allerdings dauert das Backup aufgrund der Datengröße **mehrere Tage**
2. **Das Upgrade am Wochenende durchführen** → Abteilungen werden von einem Ausfall am **Samstag 01:00–05:00 Uhr** benachrichtigt

## Krisenszenario-Auswirkungen

* Ein **unerwarteter Fehler** tritt während des Upgrades auf
* Die Datenbank **kann weder zur alten Version zurückkehren noch mit der neuen Version fortfahren**
* Selbst externe Support-Teams können das Problem nicht lösen

**Folgen:**
* Kunden **können nicht auf Zahlungs- und Bestellsysteme zugreifen**
* Mitarbeiter der Organisation (**5000+ Personen**) können nicht arbeiten
* **Reputationsverlust** und zunehmende Beschwerden entstehen

**Vorübergehende Lösung:**
* Das letzte Backup wird auf **einen neuen Server** geladen → **Hardwarekosten verdoppeln sich**
* Daten von Donnerstag und Freitag sind **nur in der Liveumgebung** vorhanden, daher tritt Datenverlust auf
* **Zwei Datenbanken mit unterschiedlichen Versionen** werden erstellt → Inkonsistenzen nehmen zu

## Rediacc-Lösung

So ändert sich alles mit Rediacc:

![Risk-Free Upgrades](/img/risk-free-upgrades.svg)

### 1. **Instant Cloning**
* Ein **Klon der 100 TB großen Datenbank wird innerhalb von Sekunden erstellt**
* Upgrade-Tests werden durchgeführt, **ohne das Livesystem zu beeinflussen**

### 2. **Geplante Backups**
* Eine stündliche [Backup-Strategie](/de/docs/backup-restore-schedules) hält für jede Stunde einen Wiederherstellungspunkt vor, und jeder Lauf lädt nur die geänderten Zellen hoch
* Ein fehlgeschlagener Schritt der Probe wird von einem frischen Fork aus wiederholt; die Backups sind die Wiederherstellungspunkte des Livesystems, kein Protokoll darüber, welcher Schritt fehlschlug

### 3. **Promote**
* Schlägt das Upgrade auf dem Fork fehl, ist **die Liveumgebung nicht betroffen**
* Gelingt es, tauscht `rdc repo promote` die Daten des Forks unter der Identität des Live-Repositorys ein und behält die alten Daten als Backup-Fork, sodass ein Promote dieses Forks es rückgängig macht
* Der Promote stoppt beide Repositories für den Tausch, und Schreibvorgänge, die das Livesystem nach dem Fork aufnahm, sind nicht in den promoteten Daten enthalten, es sei denn, das Upgrade wird auf dem Live-Repository wiederholt oder die Schreibvorgänge werden zuvor eingefroren (`rdc repo freeze`)

## Ergebnis

**Zeit- und Kosteneinsparungen:**
* Eine vollständige Kopie zum Proben dauerte **Sekunden statt eines mehrtägigen Backups**; das erste Backup von 100 TB dauert weiterhin so lange wie der Upload

**Risikofreies Upgrade:**
* Fehler wurden zuerst auf dem Fork gefunden, **bevor das Livesystem angefasst wurde**

**Kurze, geplante Ausfallzeit:**
* Der einzige Ausfall ist das Stoppen und Tauschen beim Promote, statt eines Wochenendfensters
