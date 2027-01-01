---
title: Agentische Operationen
description: Findings, der Team-Babysitter, automatisierte Chats, Stack-Labels und Feedback teilen im Rediacc-Webportal.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 14
language: de
sourceHash: "65ce84b8bfcd76de"
sourceCommit: "2b5621aa9cf3a073908565597158f5d76ffa6097"
---

Agentische Operationen machen aus Problemen auf den Maschinen eines Teams Aufgaben, die das Team sehen und angehen kann. Jedes Problem, das die Prüfungen finden, etwa ein gestoppter Container oder ein überfälliges Backup, öffnet einen gemeinsamen Chat. Ein Sicherheitshinweis eröffnet stattdessen einen Fall, und dessen Chat beginnt, wenn ein Mitglied **Mit KI beheben** wählt. Die Prüfungen, die Probleme finden, sind deterministisch und rufen kein Modell auf. Ein Modell läuft erst nach dem Klick einer Person.

## Findings

Jedes Problem ist ein Finding mit einer Quelle (advisory, health, backup, forensics oder feedback), einem Code, einem Schweregrad (info, warning, error oder critical) und einem Subjekt. Ein Finding ist open, fixing, fixed, snoozed oder dismissed. Verschwindet es, markiert das seinen Chat als gelöst und behält ihn.

Jeder Code gehört zu einer Fix-Klasse, die die Autonomie des Agenten begrenzt:

- **Auto-safe.** Risikoarme Reparaturen wie ein Container-Neustart oder das Aufräumen ungenutzter Images. Sie laufen, wenn ein Teammitglied anwesend ist, und innerhalb eines [Fensters ohne Aufsicht](/de/docs/agentic-operations-unattended).
- **Auto-with-backup.** Läuft erst nach einem erfolgreichen Snapshot und nachdem eine Person die Fragekarte beantwortet hat.
- **Operator-only.** Der Chat gibt den genauen Befehl aus und führt ihn nie selbst aus.

Fixes für Advisories laufen nie automatisch ([Sicherheitshinweise](/de/docs/security-advisories)).

Der Server speichert nur Codes, Schweregrade, Zustände und gehashte Subjekte. Repository-Namen, Container-Namen und Logzeilen bleiben im verschlüsselten Chat-Inhalt und sind nur bei entsperrter Config lesbar. Ein Backup-Fehler kommt als Reason-Code an, und sein Freitext-Detail wird auf der Maschine verschlüsselt.

## Team-Babysitter aktivieren

1. Ein Team-Admin öffnet die Teameinstellungen.
2. Legen Sie das Prüfintervall fest: aus (Standard), 15 Minuten, 30 Minuten, 1 Stunde oder 4 Stunden.

Die Prüfungen laufen im Browser eines Teammitglieds, das die Konsole geöffnet und entsperrt hat, und ohne ein solches Mitglied läuft nichts. Bei einem Intervall von 1 Stunde öffnet ein Container, der um 09:10 gestoppt wurde, bis 10:10 einen Chat. Es führt immer nur eine entsperrte Sitzung Prüfungen aus.

## Automatisierte Chats

Jedes neue oder geänderte offene Finding öffnet oder aktualisiert einen Chat, der mit deterministischem Text beginnt, etwa Container, Exit-Code und letzte Logzeilen. Automatisierte Chats werden mit dem Team geteilt und im Chatverlauf im Abschnitt **Automatisch** über den angehefteten Chats aufgeführt.

Eine Antwort ist der Zustimmungsklick, der das Modell beim jeweils genutzten KI-Anbieter startet. Bei einem Auto-safe-Fix markiert **Beheben** das Finding für das ganze Team als in Bearbeitung und öffnet seinen Chat. Der Assistent fragt Sie vor manchen Schritten, andere Schritte können ohne Frage laufen ([Assistant Chat](/de/docs/ai-console#assistant-chat)).

## Stack-Labels

Stack-Labels benennen die Komponenten, die ein Repository betreibt, etwa nginx, postgres oder php. Sie leiten Sicherheitsmeldungen an das richtige Team. Sie werden unverschlüsselt gespeichert und stammen aus einer festen Liste von Komponenten.

1. Wählen Sie bei einem Repository **Labels vorschlagen**. Ein kurzes Agentengespräch liest die Compose-Dateien, Images und laufenden Prozesse. Ein Label braucht als Beleg einen laufenden Prozess, eine Image-Schicht oder ein installiertes Paket, und jedes trägt eine Zeile davon.
2. Genehmigen, bearbeiten oder verwerfen Sie jedes Label. Vorher wird nichts gespeichert.
3. Oder fügen Sie Komponenten aus der Liste von Hand hinzu und entfernen sie, ohne den Agenten.

## Feedback teilen

**Feedback teilen** steht im Plus-Menü des Eingabefelds. Nach einem Absturz des Executors, einer fehlgeschlagenen Runde oder einem Seitenfehler zeigt der Chat zusätzlich eine Karte, die es anbietet, und bis zum Klick auf die Karte erfolgt kein Modellaufruf. Der Agent stellt ein paar Fragen und entwirft dann einen Bericht, in dem sensible Details bereinigt sind. Gesendet wird erst, wenn der Entwurf freigegeben ist.

Eine Zeile unter der Chatleiste lautet „Rediacc uses AI and can make mistakes.“ und verlinkt auf diese Seite.

## Verwandte Themen

- [Fenster ohne Aufsicht und Maschinenschlüssel](/de/docs/agentic-operations-unattended)
- [Sicherheitshinweise](/de/docs/security-advisories)
- [KI im Webportal](/de/docs/ai-console)
