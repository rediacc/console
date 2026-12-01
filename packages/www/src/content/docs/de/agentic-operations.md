---
title: Agentische Abläufe
description: Befunde, der Team-Babysitter, automatisierte Chats, das unbeaufsichtigte Zeitfenster und der Maschinenschlüssel mit ihren Risiken, Stack-Labels und Feedback teilen im Rediacc-Web-Portal.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 14
language: de
sourceHash: "17d41d0fb69cd96a"
sourceCommit: "22965a8093b04bca39db5ec0fa47924c44ed51c9"
---

# Agentische Abläufe

Agentische Abläufe machen aus Problemen auf den Maschinen eines Teams Aufgaben, die das Team sehen und angehen kann: Ein gestoppter Dienst, ein Container in der Absturzschleife, ein fehlgeschlagenes Backup, eine exponierte Komponente oder ein defekter Agent eröffnen jeweils einen gemeinsamen Chat. Die Prüfungen, die sie finden, sind deterministisch und rufen kein Modell auf. Ein Modell läuft erst nach dem Klick einer Person.

## Befunde

Jedes Problem ist ein Befund mit Quelle, Code, Schweregrad und Subjekt. Die Quellen sind Advisory, Health, Backup, Forensik und Feedback. Der Schweregrad ist info, warning, error oder critical.

Jeder Code gehört einer Behebungsklasse an, die bestimmt, wie viel Autonomie der Agent hat:

- **Auto-safe.** Risikoarme Reparaturen wie das Neustarten eines Containers oder das Aufräumen ungenutzter Images. Sie können laufen, wenn ein Teammitglied anwesend ist, und innerhalb eines unbeaufsichtigten Zeitfensters.
- **Auto-with-backup.** Läuft nur nach einem erfolgreichen Snapshot und nur, nachdem eine Person die Fragekarte beantwortet hat.
- **Operator-only.** Der Chat gibt den genauen Befehl aus und führt ihn nie aus.

Jede Behebungsstrategie für ein Advisory liegt außerhalb der automatischen Klassen und wird immer erfragt. Siehe [Sicherheitshinweise](/de/docs/security-advisories).

Der Server hält Codes, Schweregrade, Zustände und gehashte Subjekte, sodass Zähler und Chatlisten ein Neuladen, das Gerät eines anderen Mitglieds und eine abgelaufene Entsperrung überstehen. Repository-Namen, Container-Namen, Logzeilen und alle übrigen Details bleiben im verschlüsselten Chat-Text und sind erst lesbar, nachdem die Konfiguration entsperrt wurde.

Ein Befund ist open, fixing, fixed, snoozed oder dismissed. Ein Befund, der sich erledigt, setzt seinen Chat auf „gelöst“ und behält ihn.

Backup-Fehler kommen als Ursachencode aus einer festen Liste an, zum Beispiel Speicher nicht erreichbar, Authentifizierung fehlgeschlagen, Kontingent überschritten, Snapshot fehlgeschlagen oder Zeitüberschreitung. Das Freitextdetail wird auf der Maschine für den öffentlichen Schlüssel der Konfiguration verschlüsselt und verlässt sie nie im Klartext.

## Der Team-Babysitter

Ein Team-Admin legt das Prüfintervall in den Teameinstellungen fest: aus, alle 15 Minuten, 30 Minuten, 1 Stunde oder 4 Stunden. Standard ist aus.

Die Prüfungen laufen im Browser eines Teammitglieds, das die Konsole geöffnet und entsperrt hat. Ohne ein solches Mitglied läuft nichts. Bei einem Intervall von 1 Stunde eröffnet ein Container, der um 09:10 gestoppt ist, bis 10:10 einen Chat.

Jedes Team hat eine Prüf-Lease. Eine entsperrte Sitzung beansprucht sie, erneuert sie jede Minute und gibt sie beim Sperren oder Schließen frei. Die Sitzung eines zweiten Mitglieds sieht die Lease und bleibt untätig, sodass eine Prüfung nie doppelt läuft. Schließt der Inhaber den Tab, läuft die Lease ab, und eine andere entsperrte Sitzung übernimmt.

Ein Lauf liest den Maschinenzustand, den Repository-Zustand, die Forensik fehlschlagender Container und den Backup-Status des Teams, ordnet jedes Ergebnis einem Befund zu und sendet nur Codes, Schweregrade und gehashte Subjekte an den Server.

## Automatisierte Chats

Jeder neue oder geänderte offene Befund eröffnet oder aktualisiert genau einen automatisierten Chat. Der Chat beginnt mit deterministischem Text aus dem Befund, zum Beispiel Container, Repository, Exit-Code und den letzten Logzeilen.

Automatisierte Chats werden mit dem ganzen Team geteilt und im Bereich **Automatisiert** des Chatverlaufs aufgeführt, oberhalb von „Angeheftet“, jeweils mit Schweregrad und Zustand. Jedes Mitglied kann einen öffnen und ihm einen Prompt geben.

Eine Antwort ist der Zustimmungsklick, der das Modell beim eigenen KI-Anbieter dieses Mitglieds startet. Eine Auto-safe-Behebung erscheint als Ein-Klick-Aktion. Jede andere Behebung läuft über die Fragekarte, und eine Karte, die für den Freigebenden markiert ist, beantwortet ein Team-Admin. Siehe [Freigaben](/de/docs/security-advisories#approvals).

Eine Übernahme markiert das Mitglied, das an einem Befund arbeitet, sodass ein zweites Mitglied sieht, wer daran sitzt, und dem selben Chat beitritt, statt einen weiteren zu beginnen.

## Das unbeaufsichtigte Zeitfenster

Standardmäßig geschieht nichts, solange niemand anwesend ist. Ein Team-Admin kann dem Agenten erlauben, für ein festes Zeitfenster weiterzuarbeiten.

Beim Entsperren setzt der Admin das Häkchen bei **Agent arbeiten lassen, solange niemand da ist** und wählt 8, 12 oder 24 Stunden. Zuvor muss das Gefahren-Kontrollkästchen angehakt werden. Das Kontrollkästchen ist anfangs nicht angehakt, und die Zustimmung wird mit Textversion, Zeit, Benutzer und Organisation festgehalten. Eine neue Textversion fragt vor der nächsten Nutzung erneut.

Während des Zeitfensters gilt:

- Der Executor hält den Konfigurationsschlüssel nur im Arbeitsspeicher, nie auf der Festplatte, bis das Zeitfenster endet.
- Er führt die Prüfungen im Teamintervall aus und wendet nur Auto-safe-Behebungen an.
- Jede andere Behebung, jede Advisory-Strategie und jede Entscheidung, die Daten kosten könnte, wartet als Fragekarte im automatisierten Chat, und die Team-Admins erhalten einen Hinweis und eine Benachrichtigung.
- Der Executor sendet alle 2 Minuten einen Heartbeat. Ein Zeitfenster ohne Heartbeat seit 10 Minuten wird als gestoppt markiert, ein Befund „agent-stopped“ wird eröffnet, und der Admin, der es geöffnet hat, sowie die Team-Admins werden benachrichtigt.

Am Ende des Zeitfensters startet der Executor keine neue Arbeit und fragt den Admin, der es geöffnet hat: fortfahren, bis die aktuelle Aufgabe abgeschlossen ist, oder den Container sofort entfernen. Mit „Fortfahren“ darf die laufende Aufgabe höchstens 2 Stunden zu Ende laufen, danach wird der Container entfernt. In beiden Fällen wird der Schlüssel verworfen, und der Chatverlauf des Agenten bleibt erhalten.

### Risiken

Solange niemand zusieht, kann der Agent einen Dienst stoppen, Daten löschen, die eine Behebung berührt, oder eine falsche Änderung anwenden. Rediacc nutzt KI, und KI kann Fehler machen. Die Rediacc-Nutzungsbedingungen gelten für alles, was der Agent in einem Zeitfenster tut.

Der Modus bleibt für jede Installation aus, bis der geltende Einwilligungstext von Rediacc als geprüft markiert ist. Bis dahin ist die Option mit dieser Begründung deaktiviert.

Schritte mit Datenverlust deckt nie ein Zeitfenster, eine Erlaubnis oder eine Gewährung ab. Jeder stellt beim Ausführen seine eigene Frage.

## Der permanente Maschinenschlüssel

Ein Organisationsinhaber kann stattdessen einen maschinengehaltenen Schlüssel aktivieren, der eine Kopie des Organisationsschlüssels für unbeaufsichtigte Prüfungen ohne Zeitfenster entsperrt. Er unterliegt derselben Auto-safe-Grenze und derselben Prüfschranke.

Sein Gefahrentext ist strenger: Der Schlüssel auf der Maschine kann jede Konfiguration der Organisation lesen, bis er widerrufen wird. Die Zustimmung wird gesondert festgehalten, der Schlüssel erscheint mit einer Schaltfläche „Widerrufen“ in einer Liste, und ein gestohlener Schlüssel ist eine Verletzung, über die der Inhaber mit der bestehenden Verletzungsmeldung informiert wird. Er sollte nur auf einer Maschine aktiviert werden, der physisch und administrativ vertraut wird.

## Stack-Labels

Stack-Labels benennen die Komponenten, die ein Repository betreibt, zum Beispiel nginx, postgres oder php. Sie sagen Rediacc, welche Sicherheitsmeldungen das Repository betreffen, sodass eine dringende Behebung zuerst das richtige Team erreicht und der Agent mit der richtigen Komponente beginnt. Sie werden unverschlüsselt gespeichert.

Labels stammen aus einer festen Liste von Komponenten, die Advisories verwenden. Es gibt zwei Wege, sie zu setzen:

- **Labels vorschlagen.** Ein Klick auf ein Repository startet ein kurzes Agentengespräch, das Compose-Dateien, Images, laufende Prozesse und Paketmanager liest. Ein Dokument, das eine Technologie nur erwähnt, ist kein Beleg: Ein Label braucht einen laufenden Prozess, eine Image-Schicht oder ein installiertes Paket. Jedes vorgeschlagene Label trägt eine Zeile Beleg.
- **Manuell wählen.** Jede Komponente der Liste lässt sich ohne den Agenten hinzufügen oder entfernen.

Der Vorschlag wird angezeigt, bevor etwas gespeichert wird. Jedes Label wird bestätigt, bearbeitet oder abgelehnt.

## Feedback teilen

**Feedback teilen** steht im Plus-Menü der Eingabeleiste mit eigenem Symbol. Wenn ein Executor abstürzt, ein Durchlauf fehlschlägt oder ein Seitenfehler auftritt, zeigt der Chat eine kleine Karte, die fragt, ob Feedback geteilt werden soll. Bis zum Klick auf die Karte erfolgt kein Modellaufruf.

Der Agent befragt den Benutzer über Fragekarten: was erwartet wurde, was schiefging und was besser sein könnte. Danach entwirft er einen Bericht, aus dem sensible Details entfernt sind. Der Entwurf lässt sich bearbeiten, und nichts geht an Rediacc, bevor er freigegeben ist. Ein Gespräch, das einen echten Fehler enthielt, erzeugt immer einen Entwurf, der den Fehler benennt.

## Der KI-Hinweis

Eine Zeile unter der Chatleiste lautet „Rediacc nutzt KI und kann Fehler machen.“ und verlinkt auf diese Seite.
