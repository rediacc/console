---
title: Sicherheitshinweise
description: Wie Rediacc-Sicherheitshinweise ein Team erreichen, wie die Betroffenheit geprüft wird, wie Korrekturen gewählt und freigegeben werden und wie sich steuern lässt, was ankommt.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15
language: de
sourceHash: "8117b50e44767293"
sourceCommit: "aa931698b82ad88411d3961713e3e40129811a40"
---

# Sicherheitshinweise

Rediacc beobachtet öffentliche Schwachstellenquellen, kuratiert die relevanten Einträge und liefert sie als Fall an jedes Team. Ein Fall hält fest, ob die Container des Teams betroffen sind, wer ihn bearbeitet und welche Korrektur gewählt und freigegeben wurde.

## Quellen und der kuratierte Feed

Zwei Ebenen speisen das Portal:

- **Quelldatensätze.** Die OSV-Datenbank und die CISA-Liste Known Exploited Vulnerabilities, abgerufen von jeder Installation. Eine Quelle, die nicht erreichbar ist, wird als seit einem Zeitpunkt nicht abgerufen angezeigt, nie als unbedenklich.
- **Kuratierte Hinweise.** Die veröffentlichten Einträge von Rediacc: betroffene Komponenten und Versionsbereiche, eine Expositionsprüfung, der Haupt-Korrektur-Prompt, ein Schweregrad, das Kennzeichen „aktiv ausgenutzt“ und ein Broadcast-Kennzeichen. Sie werden als signierter Feed abgerufen, und die Signatur jedes Eintrags wird vor der Verwendung geprüft. Eine Installation, die den Feed nicht erreicht, zeigt weiterhin Quelldatensätze mit dem Basis-Korrektur-Prompt.

Eine Air-Gap-Installation importiert eine Feed-Datei über die CLI mit `rdc advisory import <file>`.

## Einstellungen

Die Karte **Sicherheitshinweise** in den Einstellungen steuert, was ein Benutzer erhält:

- Einen Mindestschweregrad.
- Komponenten, die übersprungen werden.
- Ob Broadcasts empfangen werden.

Ein Broadcast ist ein Hinweis, den Rediacc an jedes Team sendet, weil die Betroffenheit erst nach einer Prüfung bekannt ist. Standardmäßig gehen sie an den Inhaber und die Team-Admins, und jeder Benutzer kann sie abbestellen. Teams mit Stack-Labels erhalten außerdem die Hinweise, die zu ihren Labels passen. Siehe [Agentische Abläufe](/de/docs/agentic-operations#stack-labels).

Browser-Benachrichtigungen übermitteln den Hinweis. Der Browser zeigt auch bei geschlossenem Tab eine Systembenachrichtigung, zum Beispiel „Freigabe erforderlich“, und von den Daten des Repositorys steckt nichts in der Benachrichtigung. Siehe [Mobile App](/de/docs/mobile-app).

## Die Fall-Übersicht

**/account/advisories** listet die Fälle eines Teams mit Schweregrad, dem Kennzeichen „aktiv ausgenutzt“, Zustand, den betroffenen Repositories mit ihren Befunden, wer die Übernahme hält, dem gemeinsamen Chat sowie offenen Fragen und Freigaben.

Ein Fall ist in einem der Zustände neu, in Prüfung, nicht betroffen, betroffen, in Arbeit, wartet auf Freigabe, behoben, übersprungen, zurückgestellt oder fehlgeschlagen.

Aktionen:

- **Jetzt prüfen** führt die Expositionsprüfung aus.
- **Mit KI beheben** ist der Zustimmungsklick, der das Modell beim Anbieter des Mitglieds startet.
- **Übernehmen** markiert das Mitglied, das daran arbeitet. Die Übernahme gilt 2 Stunden und wird mit jedem Durchlauf erneuert. Ein zweites Mitglied sieht, wer sie hält, und tritt dem gemeinsamen Chat bei.
- **Mit Begründung überspringen** und **Zurückstellen** für 1, 7 oder 30 Tage.

## Expositionsprüfung

`rdc advisory check <advisory-id> [<repo-ref>...]` führt die Prüfung des Hinweises gegen Container aus, ohne Modellaufruf. Eine Prüfung liest eine Binärversion, eine Paketversion, einen Umgebungswert des Images, einen Konfigurationstreffer oder die Exposition eines Containers über seine Labels und veröffentlichten Ports. Eine Prüfung enthält keinen freien Befehl, nur erlaubte Binärdateien und Argumente, und ihre Signatur wird vor der Ausführung geprüft.

Jeder Container erhält ein Urteil:

- **Exponiert**: betroffen und erreichbar.
- **Verwundbar, nicht erreichbar**: betroffen, aber nicht erreichbar.
- **Nicht betroffen.**
- **Unbekannt**: wird als unbekannt angezeigt, nie als sicher.

## Korrekturstrategien

Der Agent bietet die passenden Strategien an, die empfohlene zuerst, als eine Fragekarte mit einem Feld für eine eigene Antwort. Der Datenverlust ist bei jeder angegeben.

| Strategie | Was geschieht | Datenverlust |
|---|---|---|
| Auf einem Fork proben, dann an Ort und Stelle anwenden | Die Korrektur läuft zuerst auf einem Fork, danach nach einem Snapshot auf dem Repository. Empfohlen. | Keiner bei Erfolg. Ein Rollback auf den Snapshot verliert spätere Schreibvorgänge. |
| An Ort und Stelle mit Snapshot | Snapshot, anwenden, prüfen. Für Patch-Level-Updates. | Ein Rollback verliert spätere Schreibvorgänge. |
| Auf einem Fork beheben, dann übernehmen | Der Fork wird übernommen, und die alten Daten bleiben als Backup-Fork erhalten. | Schreibvorgänge zwischen Fork und Übernahme gehen verloren. Die Karte nennt die Lücke in Minuten. |
| Übernahme mit Schreibsperre | Schreibvorgänge werden eingefroren, ein letzter Fork wird korrigiert und übernommen, danach tauen die Schreibvorgänge auf. | Keiner. Die Ausfallzeit entspricht der Sperre. |
| Übernahme mit Nachholen | Änderungen seit dem Fork werden vor der Übernahme zusammengeführt. | Möglich, weil das Zusammenführen auf Dateien arbeitet. Aus für Repositories mit Datenbank-Volumes. |
| Blue-Green per Routenwechsel | Der Verkehr wechselt auf den korrigierten Fork und kann sofort zurückwechseln. | Schreibvorgänge, die der Fork nicht gesehen hat. |
| Canary | Zunächst geht ein gewichteter Anteil des Verkehrs an das korrigierte Image. Nur für Cluster-Repositories. | Keiner. |
| Erst Backup | Backup, an Ort und Stelle anwenden, bei Fehler wiederherstellen. | Eine Wiederherstellung verliert spätere Schreibvorgänge. |
| Entschärfen ohne Upgrade | Eine Konfigurationsänderung beseitigt den Auslöser. | Verfügbarkeit, nicht Daten. |
| Überspringen, zurückstellen oder Risiko akzeptieren | Der Fallzustand ändert sich mit einer Begründung. | Keiner. |

Bevor ein Proben-Fork startet, fragt der Agent nach dem Netzwerk-Egress: nur Registry, Registry plus gelistete Hosts, offenes Internet oder keiner. Außerdem fragt er, ob die Daten des Forks schreibgeschützt eingehängt werden sollen. Die engste Wahl wird empfohlen.

Der Agent zeigt den Haupt-Prompt schreibgeschützt im Chat als „Prompt von Rediacc, Revision N“.

## Freigaben

Strategie, Freigabeumfang, jede Datenverlust-Entscheidung und das Überspringen beantwortet ein Team-Admin. Andere Mitglieder sehen „Wartet auf einen Team-Admin“, und jeder Team-Admin erhält einen Hinweis und eine Benachrichtigung. Die erste Antwort gilt und wird mit dem Namen des Antwortenden gespeichert. Eine dritte Person sieht „Beantwortet von“ und kann nicht erneut antworten.

Was eine Freigabe abdeckt, ist eine zweite Frage: diesen Schritt, jeden Schritt der gewählten Strategie auf diesem Repository, der keine Daten verlieren kann, dieselbe Strategie auf jedem betroffenen Repository des Teams oder eine dauerhafte Erlaubnis für die sicheren Schritte des Hinweises auf benannten Repositories. Eine Freigabe ist an einen Hash des Plans gebunden, ein anderer Plan braucht also eine eigene Freigabe, und sie läuft nach 24 Stunden ab.

Ein Schritt, der Daten verlieren kann, wird nie im Voraus abgedeckt. Jeder stellt beim Ausführen seine eigene Frage, nennt die Lücke, und keine Erlaubnis, Gewährung oder unbeaufsichtigtes Zeitfenster hebt das auf.

### Freigeben über eine Benachrichtigung

Eine Benachrichtigung öffnet **/account/approve/** mit der Anfrage. Die Seite zeigt den Plan, bevor etwas gefragt wird. Ein Team-Admin gibt mit einem Passkey frei, dessen Challenge an diese Anfrage und diesen Plan gebunden ist. Ohne Passkey fällt die Seite auf die angemeldete Sitzung und eine Step-up-Prüfung zurück.

Dieselbe Seite genehmigt auch einen Befehl, den die CLI, ein KI-Chat oder eine MCP-Freigabe ausgelöst hat. Sie zeigt Grand-Repo, Maschine, Repo, wer ihn angefordert hat, das Gerät, wie lange das her ist und einen Abgleichcode. Genehmigen Sie nur, wenn der Code mit dem übereinstimmt, der dort angezeigt wird, wo der Befehl lief. Eine Anfrage ist Ausstehend, Genehmigt, Abgelehnt, Abgelaufen oder Genehmigt und bereits verwendet; eine abgelaufene lässt sich nicht mehr genehmigen.

## Kuratierung (Root)

**/account/admin/advisories** ist die Root-Seite der erstellenden Installation. Sie listet Quelldatensätze, legt kuratierte Hinweise an und bearbeitet sie, zeigt sie gegen Prüf-Fixtures in der Vorschau und veröffentlicht oder zieht sie zurück. Jede Veröffentlichung erhöht die Revision, und ein Gespräch hält die Revision fest, mit der es begann.

**Mit KI entwerfen** nutzt den Rediacc-Anbieter und Rediacc-Guthaben. Wird das Broadcast-Kennzeichen eines Hinweises gesetzt, öffnet das einen Fall für jedes Team.
