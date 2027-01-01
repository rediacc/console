---
title: Portal-Ausführungsdetails
description: Die Seite einer einzelnen Ausführung mit Status, Autor, Dauer, Schritten und Ausgabe sowie den Schaltflächen Erneut ausführen und Jetzt ausführen.
category: Guides
tags:
  - account
subcategory: account
order: 15.3
language: de
sourceHash: "774576272a299b44"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Portal-Ausführungsdetails

Jede gespeicherte Ausführung hat unter **/account/console/runs/:runId** eine eigene Seite, die Sie über den Link **Auftragsdetails** in einer Zeile von [Ausführungen](/de/docs/portal-runs) erreichen. Der Titel lautet „Befehl auf Maschine“, darunter steht die Run-ID in kleiner Schrift.

## Gesperrte Konfiguration

Die Ausgabe einer Ausführung ist mit dem Konfigurationsschlüssel der Organisation verschlüsselt. Solange die Konfiguration gesperrt ist, zeigt die Seite nur ein Schloss und **Entsperren, um diese Ausführung anzuzeigen** samt Entsperr-Abfrage. Bis zum Entsperren wird nichts über die Ausführung gelesen oder angezeigt, denn schon Befehl und Status würden verraten, was lief.

## Fakten

Nach dem Entsperren listet die Seite:

- **Status** als Text und Badge.
- **Gestartet von**, den angemeldeten Benutzer oder einen Teamkollegen.
- **Gestartet**, in der lokalen Zeit des Browsers.
- **Dauer**, oder **Läuft** solange die Ausführung noch läuft.
- **Fehlercode** bei einer fehlgeschlagenen Ausführung.

Unter den Fakten steht die Karte der Ausführung. Der Chat und die Seite eines Befehls zeigen eine Ausführung mit derselben Karte.

## Ergebnis und Ausgabe

Die Karte hat zwei Reiter:

- **Lauf** zeigt die Schritte, mit der Zeit jedes Schritts, der eine gemeldet hat, und das Ergebnis. Eine fehlgeschlagene Ausführung nennt den Grund und was sie hinterlassen hat.
- **Ausgabe** zeigt den Text so, wie er ausgegeben wurde, höchstens die letzten 8 KB. **Kopieren** legt ihn in die Zwischenablage und heißt **Kopieren (unvollständig)**, wenn die Ausgabe länger war.

Die gespeicherte Ausgabe eines Befehls, den der Assistent ausgeführt hat, öffnet sich mit einem Klick auf **Ausgabe anzeigen**, da sie Werte enthalten kann, die vor dem Assistenten verborgen waren. Hat eine Ausführung nichts ausgegeben, steht dort **Es wurde keine Ausgabe aufgezeichnet.** Lässt sich eine Ausgabe mit dem aktuellen Schlüssel nicht öffnen, steht dort **Die Ausgabe konnte nicht geöffnet werden.**

## Ein Job, der weiterläuft

Eine losgelöste Ausführung, die noch läuft, verfolgt ihren Job auf der Maschine, und die Schritte erscheinen in der Karte, sobald sie eintreffen. Eine beendete Ausführung fragt den Executor nie, damit eine Maschine, die den Job nicht mehr kennt, aus einer gespeicherten Antwort keinen Fehler machen kann.

## Erneut ausführen und Jetzt ausführen

**Erneut ausführen** trägt die gespeicherte Befehlszeile ins Textfeld des Assistenten ein und startet nichts, sodass beim Drücken von Enter alle üblichen Prüfungen greifen. Optionen, die das Maskieren von Geheimnissen entfernt hat, bleiben leer und stehen unter **Bitte erneut eingeben**. Optionen, die es in dieser Version nicht mehr gibt, werden weggelassen und ebenfalls genannt. Die Schaltfläche wartet, bis die Ausführung geantwortet hat, und ist mit Begründung deaktiviert, wenn es den Befehl nicht mehr gibt.

**Jetzt ausführen** sehen nur die Autorin oder der Autor der Ausführung, und nur bei einem Befehl, der nicht destruktiv ist und kein maskiertes Argument hatte. Ein Klick sendet die gespeicherten Argumente ab und öffnet die Seite der neuen Ausführung. Bei einer Ausführung, die der Assistent gestartet hat, steht stattdessen **Unterhaltung öffnen** da.

## Nicht verfügbare Ausführungen

Eine Ausführung, die nach 30 Tagen gelöscht wurde, nie existierte oder zu einem Team gehört, das die betrachtende Person nicht sehen darf, bekommt eine einzige neutrale Seite: **Diese Ausführung ist nicht verfügbar. Ausführungen werden 30 Tage lang aufbewahrt.** mit dem Link **Zurück zu den Aufträgen**. Die Antwort ist in jedem Fall gleich und verrät daher nichts über die Ausführungen eines anderen Teams. Schlägt das Lesen aus einem anderen Grund fehl, erscheinen ein Satz und **Neu laden**, was nur erneut liest.
