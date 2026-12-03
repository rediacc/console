---
title: Fenster ohne Aufsicht und Maschinenschlüssel
description: Den Rediacc-Agenten weiterarbeiten lassen, während niemand anwesend ist, für ein festes Fenster oder mit einem dauerhaften Maschinenschlüssel, und die Risiken beider Wege.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 15
language: de
sourceHash: "a72ea4f03ce4025c"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

Standardmäßig passiert auf den Maschinen eines Teams nichts, solange niemand anwesend ist. Ein Team-Admin kann dem Agenten erlauben, für ein festes Fenster ohne Aufsicht weiterzuarbeiten, und ein Owner der Organisation kann sich stattdessen für einen dauerhaften Maschinenschlüssel entscheiden. Beides gilt nur für Auto-safe-Fixes ([Agentische Operationen](/de/docs/agentic-operations#findings)).

## Fenster öffnen

1. Beim Entsperren setzt ein Team-Admin den Haken bei **Let the agent work while no one is here**.
2. Setzen Sie zuerst das Gefahren-Kontrollkästchen. Es startet ohne Haken, und die Zustimmung wird mit Textversion, Zeitpunkt, Benutzer und Organisation festgehalten. Eine neue Textversion fragt vor der nächsten Nutzung erneut.
3. Wählen Sie 8, 12 oder 24 Stunden.

Während des Fensters gilt:

- Der Executor hält den Config-Schlüssel nur im Arbeitsspeicher, nie auf der Platte, bis das Fenster endet.
- Er führt die Prüfungen im Teamintervall aus und wendet nur Auto-safe-Fixes an.
- Jeder andere Fix, jede Advisory-Strategie und jede Entscheidung, die Daten kosten könnte, wartet als Fragekarte im automatisierten Chat, und die Team-Admins erhalten einen Hinweis und einen Alarm.
- Der Executor meldet sich alle 2 Minuten. Ein Fenster, das 10 Minuten schweigt, wird als gestoppt markiert, ein Finding „agent-stopped“ wird geöffnet, und der Admin, der es geöffnet hat, sowie die Team-Admins werden alarmiert.

## Ende des Fensters

Der Executor startet keine neue Arbeit und bittet den Admin, der das Fenster geöffnet hat, zwischen zwei Antworten zu wählen. Continue lässt die laufende Aufgabe höchstens 2 Stunden zu Ende laufen und entfernt dann den Container. Remove now entfernt ihn sofort. In beiden Fällen wird der Schlüssel verworfen, und der Chatverlauf des Agenten bleibt erhalten.

## Risiken

Solange niemand zusieht, kann der Agent einen Dienst stoppen, Daten löschen, die ein Fix berührt, oder eine falsche Änderung anwenden. Rediacc nutzt KI, und KI kann Fehler machen. Die Rediacc-Bedingungen gelten für alles, was der Agent in einem Fenster tut.

Schritte, die Daten vernichten, deckt nie ein Fenster, eine Erlaubnis oder eine Freigabe ab. Jeder stellt beim Ausführen seine eigene Frage. Der Modus bleibt für jede Installation aus, bis der geltende Einwilligungstext von Rediacc als geprüft markiert ist, und bis dahin ist die Option mit genau dieser Begründung deaktiviert.

## Der dauerhafte Maschinenschlüssel

Ein Owner der Organisation kann sich für einen auf der Maschine gehaltenen Schlüssel entscheiden, der eine Kopie des Organisationsschlüssels für Prüfungen ohne Aufsicht und ohne Fenster entsperrt. Es gilt dieselbe Auto-safe-Grenze und dieselbe Prüfschranke.

Der Gefahrentext ist strenger: Bis zum Widerruf kann der Schlüssel auf der Maschine jede Config der Organisation lesen. Die Zustimmung wird gesondert festgehalten, und der Schlüssel wird mit einer Schaltfläche **Revoke** aufgeführt. Ein gestohlener Schlüssel ist ein Sicherheitsvorfall, und der Owner wird über die Vorfallmeldung informiert. Aktivieren Sie ihn nur auf einer Maschine, der physisch und administrativ vertraut wird.

## Verwandte Themen

- [Agentische Operationen](/de/docs/agentic-operations)
- [Sicherheitshinweise](/de/docs/security-advisories)
- [Sicherheitsmodell](/de/docs/security-model)
