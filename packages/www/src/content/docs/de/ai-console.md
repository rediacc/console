---
title: KI im Webportal
description: Der Assistenten-Chat der Konsole, die Liste der KI-Anbieter und die Seite zu KI-Nutzung und Guthaben im Rediacc-Webportal.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 17
language: de
sourceHash: "07363a9a4d1aebb3"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

Das Webportal enthält drei KI-Seiten: den Assistenten-Chat, die Anbieterliste, aus der der Chat schöpft, und eine Seite, die die Modellnutzung und das Rediacc-KI-Guthaben ausweist. Der Chat liest sein KI-Profil aus der verschlüsselten Config, daher ist das Senden deaktiviert, solange die Config gesperrt ist ([Config Storage](/de/docs/config-storage)).

## Assistenten-Chat

Der Chat unter **/account/console/ai** ist ein Gespräch mit einem Modell, das die Infrastruktur der Organisation über dieselben Befehle wie die [Web-Konsole](/de/docs/web-console) lesen und bedienen kann. Er beantwortet Fragen wie, welche Repositories laufen, wann jedes Backup zuletzt lief oder ob etwas nicht gesund ist, und handelt auf Grundlage der Antwort.

1. Öffnen Sie den Chat und tippen Sie eine Frage oder eine Anweisung. Mit Stop beenden Sie eine Antwort, die noch gestreamt wird.
2. Um eine Ressource nicht benennen zu müssen, öffnen Sie den Chat von einer Maschinen- oder Repository-Seite aus, die sie als Kontext anhängt.
3. Wählen Sie optional Modell und Effort. Beide übernehmen standardmäßig das Anbieterprofil und gelten für die nächste Nachricht.
4. Prüfen Sie jeden Befehl, den der Chat zur Genehmigung zurückhält. Der Chat zeigt den vollständigen Befehl, und eine Genehmigung führt diesen Befehl einmal aus. Manche Genehmigungen erfordern einen Tipp auf den Passkey. Dangerously allow gilt nicht für Befehle, die die KI vorschlägt ([Genehmigungen](/de/docs/config-storage#approvals)).

Die KI kann sich irren. Vor manchen Schritten fragt sie, andere Schritte können ohne Rückfrage laufen: Sie liest Logs und Dateien, erstellt Backup-Snapshots, legt Forks an und nimmt in einem Fork Änderungen vor, die sich rückgängig machen lassen. Ein Shell-Befehl, der in einem Fork erlaubt ist, kann dort Dateien löschen. Sorgen Sie vor dem Start für ein getestetes Backup.

Eine bearbeitete Nachricht behält die frühere Version, und die Versionspfeile wechseln zwischen den Zweigen. Konversationen werden nach letzter Nutzung aufgelistet und lassen sich anheften, wieder öffnen und löschen. Zum Öffnen einer gespeicherten Konversation muss die Config entsperrt sein. Token-Zähler neben einer Antwort zeigen Eingabe- und Ausgabe-Token, und ein Guthaben-Chip zeigt den Stand, wenn Rediacc KI der Anbieter ist.

## KI-Anbieter

Die Liste unter **/account/console/ai-providers** legt fest, welche Modelle der Assistent nutzen kann. Ein Anbieter ist ein Profil: ein Preset (etwa Anthropic oder ein eigener Endpunkt), eine Basis-URL, ein Modell, eine maximale Ausgabegröße und ein optionaler Standard-Effort. Schlüssel werden in die verschlüsselte Config geschrieben. Wenn Sie unseren gehosteten Befehlsdienst nutzen, öffnet er sie in seinem Arbeitsspeicher, um Ihren Anbieter aufzurufen; unser Kontoserver speichert sie nur in verschlüsselter Form. Wenn Sie Ihren eigenen Dienst betreiben, bleiben sie auf Ihren Servern.

1. Wählen Sie **Add provider**, füllen Sie das Profil aus und speichern Sie. Edit ändert ein bestehendes Profil, und ein leerer Schlüssel behält den gespeicherten.
2. Wählen Sie **Test**. Ein echter Aufruf muss ein Test-Tool verwenden und antworten. Das Ergebnis zeigt bestanden oder fehlgeschlagen mit Grund, den HTTP-Status, die Latenz und die beobachteten Fähigkeiten (Streaming, Tools).
3. Mit **Make default** legen Sie das Profil fest, mit dem der Assistent startet. **Remove** löscht es aus der Config.

Anbieter gelten pro Config. Organisationsanbieter gelten für jedes Team ohne eigene, und Teamanbieter haben für dieses Team Vorrang. Owner und Admins verwalten die Anbieter der Organisation, Team-Admins die ihres Teams. Der Modellrichtlinien-Block auf derselben Seite schränkt ein, welche Modelle Mitglieder nutzen dürfen.

## KI-Nutzung und Guthaben

Die Seite unter **/account/ai-credits**, als Reiter AI in den Kontoeinstellungen angezeigt, weist die Modellnutzung und das Rediacc-KI-Guthaben aus.

1. Wählen Sie einen Zeitraum. Er legt das Fenster für jede Tabelle fest.
2. Lesen Sie die Nutzung nach Tag, Modell und Mitglied ab: Aufrufe, fehlgeschlagene Aufrufe sowie Eingabe-, Ausgabe- und gecachte Token. Owner und Admins sehen jedes Mitglied, Member nur sich selbst.
3. Mit **Export CSV** laden Sie den Zeitraum herunter.

Bei Plänen mit Rediacc KI zeigen die Guthaben-Kontingente, was gewährt wurde, wann jedes abläuft und in welchem Zustand es ist (active, expired oder refunded). Ein niedriger Stand wird markiert, und Guthaben werden über den Support aufgeladen. Die Seite weist darauf hin, wenn Rediacc KI für die Organisation aus oder für alle pausiert ist. Auch die Nutzung über die eigenen Anbieterschlüssel der Organisation erscheint hier.

## Verwandte Themen

- [Agentische Operationen](/de/docs/agentic-operations)
- [Web-Konsole](/de/docs/web-console)
- [Config Storage](/de/docs/config-storage)
