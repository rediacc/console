---
title: Fenster ohne Aufsicht und Maschinenschlüssel
description: Den Rediacc-Agenten weiterarbeiten lassen, während niemand anwesend ist, für ein festes Fenster oder mit einem Maschinenschlüssel, und die Risiken beider Wege.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 15
language: de
sourceHash: "a90549edbe4dcd1a"
sourceCommit: "ad1f34d80f1620aa8fa9c49de96d59e6d4c5e49d"
---

Standardmäßig passiert auf den Maschinen eines Teams nichts, solange niemand anwesend ist. Ein Team-Admin kann dem Agenten erlauben, für ein festes Fenster ohne Aufsicht weiterzuarbeiten, und ein Owner der Organisation kann sich stattdessen für einen Maschinenschlüssel entscheiden, der höchstens 30 Tage gilt. Beides gilt nur für Auto-safe-Fixes ([Agentische Operationen](/de/docs/agentic-operations#findings)).

## Fenster öffnen

1. Beim Entsperren setzt ein Team-Admin den Haken bei **Den Agenten arbeiten lassen, wenn niemand da ist**.
2. Wählen Sie 8, 12 oder 24 Stunden.
3. Lesen Sie die folgende Warnung und setzen Sie den Haken in ihrem Kontrollkästchen. Es startet ohne Haken, und das Fenster öffnet sich erst, wenn er gesetzt ist. Die Zustimmung wird mit Textversion, Zeitpunkt, Benutzer und Organisation festgehalten. Eine neue Textversion fragt vor der nächsten Nutzung erneut.

Während des Fensters gilt:

- Der Executor öffnet in seinem Arbeitsspeicher die freigegebenen Maschinen und Repositories, den SSH-Schlüssel und die Einstellungen der Config ([Einzelheiten](/de/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)). Die Freigabe liegt versiegelt auf dem Kontoserver, bis sie abläuft.
- Er führt die Prüfungen im Teamintervall aus und wendet nur Auto-safe-Fixes an.
- Jeder andere Fix und jede Entscheidung, die Daten kosten könnte, wartet als Fragekarte im automatisierten Chat, und die Team-Admins erhalten einen Hinweis und einen Alarm.
- Der Executor meldet sich alle 2 Minuten. Ein Fenster, das 10 Minuten schweigt, wird als gestoppt markiert, ein Finding „agent-stopped“ wird geöffnet, und der Admin, der es geöffnet hat, sowie die Team-Admins werden alarmiert.

## Ende des Fensters

Der Executor startet keine neue Arbeit und bittet den Admin, der das Fenster geöffnet hat, zwischen zwei Antworten zu wählen. **Bis zum Abschluss der aktuellen Aufgabe weiterlaufen (höchstens 2 Stunden)** lässt die laufende Aufgabe weiterlaufen, bis sie fertig ist, längstens bis die Freigabe abläuft, und entfernt dann den Container. **Container jetzt entfernen** entfernt ihn sofort. Wenn die Arbeit beendet ist, verwirft der Executor die geöffneten Teile der Config. Der Chatverlauf des Agenten bleibt erhalten.

## Risiken

Solange niemand zusieht, kann der Agent einen Dienst stoppen, Daten löschen, die ein Fix berührt, oder eine falsche Änderung anwenden. Rediacc nutzt KI, und KI kann Fehler machen. Die Rediacc-Bedingungen gelten für alles, was der Agent in einem Fenster tut.

Schritte, die Daten vernichten, deckt nie ein Fenster, eine Erlaubnis oder eine Freigabe ab. Jeder stellt beim Ausführen seine eigene Frage. Der Modus bleibt für jede Installation aus, bis der geltende Einwilligungstext von Rediacc als geprüft markiert ist, und bis dahin ist die Option mit genau dieser Begründung deaktiviert.

## Der Maschinenschlüssel

Ein Owner der Organisation kann sich für einen Schlüssel entscheiden, den eine Maschine hält, für Prüfungen ohne Aufsicht und ohne Fenster. Er öffnet die freigegebenen Maschinen und Repositories, den SSH-Schlüssel und die Einstellungen der Config, und er enthält den Organisationsschlüssel nicht. Es gilt dieselbe Auto-safe-Grenze und dieselbe Prüfschranke.

Der Gefahrentext ist strenger: Bis er widerrufen wird oder abläuft (nach höchstens 30 Tagen), kann der Schlüssel auf der Maschine die freigegebenen Maschinen und Repositories mit ihren Secrets öffnen. Die Zustimmung wird gesondert festgehalten, und der Schlüssel wird mit einer Schaltfläche **Widerrufen** aufgeführt. Ein gestohlener Schlüssel ist ein Sicherheitsvorfall, und der Owner wird über die Vorfallmeldung informiert. Aktivieren Sie ihn nur auf einer Maschine, der physisch und administrativ vertraut wird.

## Verwandte Themen

- [Agentische Operationen](/de/docs/agentic-operations)
- [Sicherheitshinweise](/de/docs/security-advisories)
- [Sicherheitsmodell](/de/docs/security-model)
