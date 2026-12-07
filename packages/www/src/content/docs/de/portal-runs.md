---
title: Portal-Ausführungen
description: Die Seite Ausführungen mit allen Befehlen, die auf den Maschinen der Organisation gelaufen sind, den Filter-Chips, dem Schrittbalken und dem Link zu den Details jeder Ausführung.
category: Guides
tags:
  - account
subcategory: account
order: 15.2
language: de
sourceHash: "b93a538922a4ffca"
sourceCommit: "d86b56316d33410a7b2c8044bcf09199594ab3aa"
---

# Portal-Ausführungen

Unter **/account/console/runs** steht der Verlauf aller Befehle. Jeder Befehl, den der Executor der Organisation ausführt, hinterlässt eine Zeile, deshalb muss für die Seite keine Maschine angegeben werden. Eine fehlgeschlagene Ausführung und eine, die sofort beendet war, stehen genauso in der Liste wie jede andere.

## Filter-Chips

Vier Chips grenzen die Liste ein. Es ist immer genau einer aktiv, und ein Wechsel beginnt die Liste wieder bei der neuesten Ausführung:

- Der erste Chip zeigt die Ausführungen, die der angemeldete Benutzer gestartet hat. Er ist beim Öffnen ausgewählt.
- **Team** zeigt die Ausführungen des Teams des Benutzers.
- **Laufend** zeigt die Ausführungen, die noch in Arbeit sind.
- **Fehlgeschlagen** zeigt die Ausführungen, die mit einem Fehler endeten.

Das Textfeld über der Tabelle filtert die geladenen Zeilen nach Befehl, Maschine oder Repository.

## Die Ausführungsliste

Die Zeilen kommen mit der neuesten zuerst, 25, 50 oder 100 pro Seite, und mit **Zurück** und **Weiter** blättern Sie durch. Die Seite zeigt keine Gesamtzahl, weil das Zählen aller Ausführungen der Organisation mehr kosten würde, als die Liste wert ist. Die aktuelle Seite wird alle paar Sekunden neu gelesen, sodass eine laufende Zeile ohne Neuladen mit dem Executor Schritt hält.

Jede Zeile zeigt:

- **Befehl**, den Befehlspfad, zum Beispiel eine Ausführung von `repo up`.
- **Maschine**, auf der sie lief, leer bei einer Ausführung ohne Maschine.
- **Status** als Badge: Läuft, Losgelöst, Erfolgreich, Warnungen, Fehlgeschlagen, Abgebrochen oder Verloren. Verloren heißt, dass der Executor die Ausführung nicht mehr meldet und ihr Ausgang daher unbekannt ist.
- **Gestartet** als relative Zeitangabe.
- **Schritte**, ein gestapelter Balken bei einer Ausführung mit gemeldeten zeitgemessenen Schritten. Beim Öffnen werden die Schritte nach Dauer sortiert aufgelistet, die langsamsten zuerst.
- **Auftragsdetails**, ein Link zur [eigenen Seite der Ausführung](/de/docs/portal-run-detail).

Passt keine Ausführung zu Chip und Text, sagt die Tabelle das, statt Zeilen zu zeigen. Ausführungen werden 30 Tage aufbewahrt und dann gelöscht, ältere Einträge erscheinen also nicht.
