---
title: Portal-Inventar
description: Die Inventar-Startseite mit der Nutzungsleiste für Backup-Speicher, Maschinenplätze und KI-Guthaben und einer Statuskarte pro Maschine.
category: Guides
tags:
  - account
subcategory: account
order: 15
language: de
sourceHash: "5baa6dd65c628062"
sourceCommit: "4a998fea0a9c05d6f84d66c137d5bf40d45f4c12"
---

# Portal-Inventar

Das Inventar ist die Startseite des Portals unter **/account/dashboard**. Es beantwortet auf einen Blick zwei Fragen: wie viel vom Plan genutzt wird und ob jede Maschine gesund ist.

## Nutzungsleiste

Die Leiste über den Karten enthält drei Kacheln in dieser Reihenfolge:

- **Backup-Speicher** zeigt den belegten Backup-Speicherplatz im Verhältnis zum Kontingent des Plans. Melden Maschinen in den letzten 24 Stunden fehlgeschlagene Backups, ergänzt die Kachel die Anzahl und wie viele Maschinen geantwortet haben.
- **Maschinenplätze** zeigt die belegten Plätze im Verhältnis zur Gesamtzahl des Abonnements. Eine Maschine belegt einen Platz, sobald sie eine Lizenz aktiviert.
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

Die Karten setzen eine entsperrte Konfiguration voraus. Solange sie gesperrt ist, zeigt die Seite stattdessen den Sperrhinweis. Enthält der Plan die Web-Konsole nicht, zeigt die Seite einen Link zum Plan, und enthält die entsperrte Konfiguration keine Maschine, steht dort ein entsprechender Hinweis.

## Mehr anfordern

Jede Nutzungskachel hat für Organisationsadministratoren die Schaltfläche **Mehr anfordern**. Sie öffnet einen Dialog, in dem die gewünschte Menge und optional eine Notiz angegeben werden. Mit dem Absenden wird die Anfrage gestellt, und die Kachel zeigt anstelle der Schaltfläche die ausstehende Menge. Pro Art bleibt immer nur eine Anfrage offen.
