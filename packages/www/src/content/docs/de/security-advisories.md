---
title: Sicherheitshinweise
description: Wie Sicherheitshinweise ein Team erreichen, wie die Exposition geprüft wird, wer eine Lösung freigibt und wie man steuert, was man erhält.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15
language: de
sourceHash: "07c071a3bfbb96a4"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# Sicherheitshinweise

Rediacc beobachtet öffentliche Schwachstellenquellen, kuratiert die Einträge, auf die es ankommt, und liefert sie jedem Team als Fall. Ein Fall hält fest, ob die Container des Teams betroffen sind, wer ihn bearbeitet und welche Lösung gewählt und freigegeben wurde.

## Quellen und der kuratierte Feed

- **Quelldatensätze** stammen aus der OSV-Datenbank und der CISA-Liste Known Exploited Vulnerabilities. Eine Quelle, die sich nicht erreichen lässt, wird als seit einem Zeitpunkt nicht abgerufen angezeigt, nie als sauber.
- **Kuratierte Hinweise** sind die veröffentlichten Einträge von Rediacc: betroffene Komponenten und Versionen, eine Exposure-Sonde, ein Lösungs-Prompt, ein Schweregrad und ein Flag für bekannte Ausnutzung. Sie kommen als signierter Feed an, und die Signatur jedes Eintrags wird vor der Nutzung verifiziert.

Air-Gapped-Installationen importieren eine Feed-Datei mit `rdc advisory import <file>`.

## Einstellungen

Die Karte **Security advisories** in den Einstellungen legt einen Mindestschweregrad, zu überspringende Komponenten und den Empfang von Broadcasts fest. Ein Broadcast geht an jedes Team, weil sich die Betroffenheit erst nach einer Prüfung zeigt. Er erreicht standardmäßig den Owner und die Team-Admins, und jeder Benutzer kann abbestellen. Teams mit Stack-Labels erhalten außerdem passende Hinweise ([Agentische Operationen](/de/docs/agentic-operations#stack-labels)).

## Das Fall-Board

`/account/advisories` listet die Fälle eines Teams mit Schweregrad, Zustand, betroffenen Repositories und Urteilen, dem Inhaber der Übernahme, dem gemeinsamen Chat und offenen Fragen.

| Aktion | Wirkung |
|---|---|
| **Jetzt prüfen** | Führt die Exposure-Prüfung aus |
| **Mit KI beheben** | Der Zustimmungsklick, der das Modell beim eigenen Anbieter des Mitglieds startet |
| **Übernehmen** | Markiert das Mitglied als Bearbeiter, andere sehen den Inhaber und treten dem Chat bei |
| **Überspringen**, **Zurückstellen** | Schließt den Fall mit einer Begründung oder blendet ihn für 1, 7 oder 30 Tage aus |

## Exposure-Prüfung

`rdc advisory check <advisory-id> [<repo-ref>...]` führt die Sonde des Hinweises gegen Container aus, ohne Modellaufruf, und gibt jedem Container ein Urteil: exposed, vulnerable but unreachable, unaffected oder unknown (wird nie als sicher behandelt). Siehe [Sicherheitshinweise: Prüfungen und Lösungen](/de/docs/security-advisories-fixes#exposure-check).

## Lösungsstrategien

Die [Strategien](/de/docs/security-advisories-fixes#strategies) sind definiert, jede mit ihrem genannten Datenverlust. Die Fragekarte, die sie anbietet, ist geplant und noch nicht angebunden.

## Genehmigungen

Heute arbeitet der Assistent im Chat des Falls wie in jedem anderen Chat: Vor manchen Schritten fragt er, andere Schritte können ohne Rückfrage laufen ([Assistant Chat](/de/docs/ai-console#assistant-chat)). Geplant und noch nicht angebunden: Ein Team-Admin beantwortet die Strategie, den Freigabeumfang und jede Entscheidung mit Datenverlust, und die erste Antwort gewinnt und wird mit dem Namen des Antwortenden gespeichert.

Sobald das angebunden ist, deckt eine Genehmigung einen einzelnen Schritt ab, jeden datensicheren Schritt der gewählten Strategie auf einem Repository, dieselbe Strategie auf jedem betroffenen Repository oder eine dauerhafte Erlaubnis für die sicheren Schritte des Hinweises auf benannten Repositories. Eine Genehmigung ist an den Plan gebunden, sodass ein anderer Plan eine eigene braucht, und sie läuft nach 24 Stunden ab. Ein Schritt, der Daten verlieren kann, wird nie vorab genehmigt: Er fragt beim Ausführen, und keine Erlaubnis räumt ihn frei.

### Aus einem Alarm genehmigen

1. Öffnen Sie den Alarm, der mit der Anfrage zu `/account/approve/` führt.
2. Lesen Sie den Plan, der angezeigt wird, bevor etwas gefragt wird.
3. Genehmigen Sie mit einem Passkey, der an diese Anfrage gebunden ist. Ohne Passkey werden die angemeldete Sitzung und eine Step-up-Prüfung verwendet.

Dieselbe Seite genehmigt Befehle, die von der CLI ausgelöst wurden, mit einem Abgleichscode. Genehmigen Sie nur, wenn er mit dem Code übereinstimmt, der dort angezeigt wird, wo der Befehl lief. Eine abgelaufene Anfrage lässt sich nicht genehmigen.

## Kuratierung (Root)

`/account/admin/advisories` ist die Redaktionsseite der Root-Installation. Sie listet Quelldatensätze auf, bearbeitet kuratierte Hinweise, zeigt sie gegen Sonden-Fixtures vorab an und veröffentlicht oder zieht sie zurück. **Mit KI entwerfen** nutzt Rediacc-Guthaben. Ein Broadcast-Flag öffnet für jedes Team einen Fall.

## Verwandte Themen

- [Sicherheitshinweise: Prüfungen und Lösungen](/de/docs/security-advisories-fixes)
- [Agentische Operationen](/de/docs/agentic-operations)
- [Sicherheit für KI-Agenten](/de/docs/ai-agents-safety)
