---
title: Portal-Inventar
description: "Auf einen Blick sehen, ob jeder Server gesund ist: eine Statuskarte pro Maschine und wie viel Backup-Speicher, Maschinen und KI-Guthaben genutzt werden."
category: Guides
tags:
  - account
subcategory: account
order: 15
language: de
sourceHash: "def06f011dac6164"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Portal-Inventar

Das Inventar ist die Startseite des Portals unter **/account/dashboard**. Es beantwortet auf einen Blick zwei Fragen: wie viel vom Tarif genutzt wird und ob jede Maschine gesund ist.

## Nutzungsleiste

Die Leiste über den Karten enthält drei Kacheln in dieser Reihenfolge:

- **Backup-Speicher** zeigt den belegten Backup-Speicherplatz im Verhältnis zum Kontingent des Tarifs. Melden Maschinen in den letzten 24 Stunden fehlgeschlagene Backups, ergänzt die Kachel die Anzahl und wie viele Maschinen geantwortet haben.
- **Maschinen** zeigt die Maschinen, die zählen, im Verhältnis zur Zahl, die der Tarif abdeckt, und wie viele neu sind. Eine neue Maschine zählt nach 7 Tagen.
- **KI-Guthaben** zeigt das verbleibende Guthaben oder `Mit eigenem Anbieter`, wenn die Organisation einen eigenen Modellanbieter nutzt.

Jede Kachel füllt sich, sobald ihre Antwort eintrifft, sodass eine langsame Antwort die anderen nie blockiert.

## Maschinenkarten

Unter der Leiste erhält jede Maschine der entsperrten Konfiguration eine eigene Karte. Eine erreichbare Karte zeigt:

- Die Anzeigen **Datastore**, **Arbeitsspeicher** und **Container**.
- Das Betriebssystem, die Anzahl der vCPUs und die Laufzeit.
- Die Repositories nach Zustand gruppiert: laufend, eingehängt oder gestoppt.
- **Sicherungen**: die Zahl der gesicherten und geprüften Repositories, das Alter des letzten Laufs und eine Warnung, wenn ein laufendes Repository kein Backup hat.
- Chips für Zertifikate samt nächstem Ablaufdatum, den letzten Scrub des Speichers und gültige Lizenzen.

Eine Maschine, die nicht antwortet, erscheint als Karte „Nicht erreichbar“ mit dem Hinweis, zu prüfen, ob sie eingeschaltet und erreichbar ist. Die Aktualisieren-Schaltfläche einer Karte liest nur diese Maschine neu ein. **Maschine ansehen** öffnet die eigene Seite der Maschine.

Die Karten setzen eine entsperrte Konfiguration voraus. Solange sie gesperrt ist, zeigt die Seite stattdessen den Sperrhinweis. Enthält der Tarif die Web-Konsole nicht, zeigt die Seite einen Link zum Tarif, und enthält die entsperrte Konfiguration keine Maschine, steht dort ein entsprechender Hinweis.

## Die Seite einer Maschine oder eines Repositorys

Beide Seiten beginnen damit, wie es gerade steht. Die Zahlen kommen von der Maschine selbst, einige Sekunden nachdem sich die Seite geöffnet hat.

Darunter steht, was man am häufigsten tut, zum Beispiel eine Kopie, ein Backup mit Test oder ein Blick ins Protokoll. Diese Maschine oder dieses Repository ist schon eingetragen. Danach listet die Seite einer Maschine ihre Repositorys auf, und die Seite eines Repositorys zeigt seine letzten Ausführungen. Die vollständige Liste der Befehle öffnet sich über eine Zeile weiter unten.

**Namen ohne App** listet Repositorys auf, die in der Konfiguration für eine Maschine stehen und die es auf der Maschine nicht gibt. **Namen entfernen** sieht noch einmal auf der Maschine nach und fragt, bevor etwas geändert wird.

## Mehr anfordern

Jede Nutzungskachel hat für Organisationsadministratoren die Schaltfläche **Mehr anfordern**. Sie öffnet einen Dialog, in dem die gewünschte Menge und optional eine Notiz angegeben werden. Mit dem Absenden wird die Anfrage gestellt, und die Kachel zeigt anstelle der Schaltfläche die ausstehende Menge. Pro Art bleibt immer nur eine Anfrage offen.
