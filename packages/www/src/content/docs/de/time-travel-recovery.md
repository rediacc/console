---
title: Zeitreisen-Wiederherstellung
description: "Stellen Sie vor Wochen gelöschte Daten aus Repository-Snapshots wieder her, auch wenn normale Sicherungen diese Zeit bereits überschritten haben."
category: Use Cases
tags:
  - backup
  - storage
subcategory: resilience
order: 2
language: de
sourceHash: "56c06a26fc47d2f6"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

> **Wenn andere Daten für immer verlieren, können Sie in die Vergangenheit reisen.**

**Hinweis:** Dies ist ein **Anwendungsbeispiel**, das zeigt, wie Rediacc mit dieser Art von Problem umgeht. Wir sind ein Startup. Das sind realistische Szenarien, für die das Produkt entwickelt wurde, keine Kundenfallstudien, die wir bereits abgeliefert haben.

**Krisenszenario:** Ein neuer Mitarbeiter hat vor drei Wochen **versehentlich** kritische Zeilen aus Ihrer Live-Datenbank gelöscht. Ihr Backup-System bewahrt nur 2 Wochen an Verlauf. Mit einem normalen Setup sind diese Daten verloren.

## Das Problem

Mehmet ist für die Datenbank einer großen E-Commerce-Plattform zuständig. Eines Morgens beschweren sich Kunden, dass frühere Bestelldaten **nicht mehr sichtbar** sind. Er untersucht die Situation. Ein neu eingestellter Entwickler hatte vor drei Wochen **versehentlich** kritische Zeilen aus der Live-Datenbank gelöscht, indem er **sich mit der Live-Datenbank statt mit der Testumgebung verband**. Der klassische Fehler, den jeder DBA entweder selbst gemacht hat oder bei einem Junior beobachtet hat.

**Vorhandenes Backup-System:**
* Vollständige Backups werden einmal pro Woche erstellt
* **Inkrementelle Backups** werden täglich aufgezeichnet

**Das Dilemma:** Die Löschung erfolgte **vor dem Datum der Vollsicherungen**, sodass die verlorenen Daten in keiner Backup-Datei enthalten sind. Tägliche Backups zeichnen **nur die neuesten Daten auf**, sodass **gelöschte Elemente nicht wiederhergestellt werden können**.

## Krisenauswirkungen

Aufgrund verlorener Daten:
* Kunden können **Rückerstattungsanträge nicht bearbeiten**
* Im Zahlungssystem treten Inkonsistenzen auf
* Beschwerden verbreiten sich schnell in den sozialen Medien

**Ergebnisse:**
* Das Kundensupport-Team steht unter **starkem Druck**
* Der Ruf des Unternehmens wird **schnell geschädigt**
* Die manuelle Datenrettung bringt **nur einen Teil der Daten** zurück

**Zusätzliche Herausforderung:**
* Um die Speicherkosten zu senken, behält das Unternehmen **nur die Backups der letzten 2 Wochen**
* Die gelöschten Daten befinden sich nicht in den **aktuellen Backups**

## Rediacc-Lösung

Hier ist das Zeitmaschinen-Setup, das Mehmet mit Rediacc aufbaut:

![Time Travel Recovery](/img/time-travel-recovery.svg)

### 1. **Schnappschüsse**
* Rediacc erstellt automatisch stündlich Snapshots des Systems
* Diese Schnappschüsse decken auch die Momente unmittelbar vor dem Löschen der Daten ab

### 2. **Reise in die Vergangenheit**
* Mehmet wählt mit `rdc backup restore --at` einen Zeitpunkt kurz vor dem Löschen
* Der 3 Wochen alte Snapshot wird unter einem neuen Namen neben der Live-Datenbank wiederhergestellt. Wie lange das dauert, hängt von seiner Größe ab

### 3. **Vollständige Wiederherstellung**
* Die wiederhergestellte Kopie enthält die gelöschten Zeilen noch. Mehmet kopiert sie zurück in die Live-Datenbank
* Eine Wiederherstellung bringt die in Rediacc gespeicherten Secrets nicht zurück. Mehmet setzt die für die Kopie nötigen neu mit `rdc repo secret set`

## Ergebnis

* Die gelöschten Zeilen sind **zurück in der Live-Datenbank**
* Die Live-Datenbank **lief während der Wiederherstellung weiter**
* Jeder stündliche Snapshot speicherte **nur die geänderten Daten**
