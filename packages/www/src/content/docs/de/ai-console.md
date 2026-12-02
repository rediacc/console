---
title: KI im Web-Portal
description: Der Assistenten-Chat der Konsole, die Liste der KI-Anbieter und die Seite für KI-Nutzung und Guthaben im Rediacc-Web-Portal.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 17
language: de
sourceHash: "ec4ebd23e579d14a"
sourceCommit: "3a27de8dcbfe7b68f530c8f784f2ad12155197fd"
---

# KI im Web-Portal

Das Web-Portal bietet drei KI-Seiten: den Assistenten-Chat, die Anbieterliste, auf die der Chat zurückgreift, und eine Seite mit der Modellnutzung und dem Guthaben der Rediacc AI. Jeder Abschnitt unten nennt den Zweck der Seite und ihre wichtigsten Aktionen.

## Assistenten-Chat

Der Assistenten-Chat unter **/account/console/ai** ist ein Gespräch mit einem Modell, das die Infrastruktur der Organisation lesen und bedienen kann, und zwar über dieselben Befehle wie die [Web-Konsole](/de/docs/web-console). Er eignet sich für Fragen wie: Welche Repositories laufen gerade, wann lief das letzte Backup, ist etwas nicht in Ordnung? Und er kann anschließend gleich handeln.

Wichtigste Aktionen:

- **Fragen oder anweisen.** Das Eingabefeld sendet die Nachricht, mit Stopp beenden Sie eine Antwort, die noch gestreamt wird. Vorschläge im leeren Chat decken Maschinen, Repositories, Backups und Zustand ab.
- **Kontext hinzufügen.** Ein Chat, der von einer Maschinen- oder Repository-Seite geöffnet wird, kann diese Ressource anhängen, sodass keine Namen nötig sind.
- **Modell und Aufwand wählen.** Beide Auswahlfelder übernehmen die Einstellung des Anbieterprofils und gelten für die nächste Nachricht.
- **Befehle freigeben.** Jeder Befehl, den der Assistent vorschlägt und der Daten ändert oder löscht, verlangt seine eigene Freigabe: Der Chat zeigt den vollständigen Befehl, und ein Fingertipp mit dem Freigabeschlüssel führt genau diesen Befehl einmal aus. Das gilt in jedem Modus, auch bei Dangerously allow, sodass der Assistent nie einen gefährlichen Befehl ohne den Fingertipp einer Person ausführt. Siehe [Freigaben](/de/docs/config-storage#approvals).
- **Bearbeiten und verzweigen.** Eine bearbeitete Nachricht behält die frühere Fassung, und die Versionspfeile wechseln zwischen den Zweigen.
- **Verlauf verwalten.** Unterhaltungen erscheinen nach letzter Nutzung, lassen sich anheften, erneut öffnen und löschen. Zum Öffnen einer gespeicherten Unterhaltung muss die Konfiguration entsperrt sein.

Der Chat liest sein KI-Profil aus der verschlüsselten Konfiguration, daher ist das Senden bei gesperrter Konfiguration deaktiviert. Zum Entsperren siehe [Konfigurationsspeicher](/de/docs/config-storage). Die Token-Zähler neben einer Antwort zeigen Eingabe- und Ausgabe-Token, und ein Guthaben-Chip zeigt den Stand, wenn Rediacc AI der Anbieter ist.

## KI-Anbieter

Die Anbieterliste unter **/account/console/ai-providers** legt fest, welche Modelle der Assistent nutzen kann. Jeder Anbieter ist ein Profil aus Voreinstellung (zum Beispiel Anthropic oder ein eigener Endpunkt), Basis-URL, Modell, maximaler Ausgabegröße und optionalem Standardaufwand. Schlüssel werden in die verschlüsselte Konfiguration geschrieben und nie an Rediacc gesendet.

Wichtigste Aktionen:

- **Anbieter hinzufügen** öffnet das Profilformular, Bearbeiten ändert ein bestehendes Profil. Ein leer gelassener Schlüssel behält den gespeicherten.
- **Testen** führt einen echten Aufruf aus, bei dem das Modell ein Test-Tool aufrufen und antworten muss. Das Ergebnis meldet Erfolg oder Fehlschlag mit Grund, den HTTP-Status, die Latenz und die beobachteten Fähigkeiten (Streaming, Tools).
- **Als Standard festlegen** markiert das Profil, mit dem der Assistent startet.
- **Entfernen** löscht das Profil aus der Konfiguration.

Anbieter gelten pro Konfiguration. Anbieter der Organisation gelten für jedes Team ohne eigene, und Team-Anbieter haben für ihr Team Vorrang. Owner und Admins verwalten die Anbieter der Organisation, Team-Admins die ihres Teams. Über den Block mit der Modellrichtlinie auf derselben Seite kann eine Organisation außerdem einschränken, welche Modelle ihre Mitglieder nutzen dürfen.

## KI-Nutzung und Guthaben

Die Seite unter **/account/ai-credits**, in den Kontoeinstellungen als Tab „KI“ zu sehen, zeigt, wofür die Modelle genutzt wurden und wie hoch das Rediacc-AI-Guthaben ist. Sie dient dazu, die Kosten zu prüfen und unerwartete Verbraucher zu finden.

Wichtigste Aktionen:

- **Zeitraum wählen.** Die Zeitraumauswahl legt das Fenster für alle Tabellen fest.
- **Nutzung lesen.** Die Nutzung ist nach Tag, Modell und Mitglied aufgeschlüsselt, mit Aufrufen, fehlgeschlagenen Aufrufen sowie Eingabe-, Ausgabe- und zwischengespeicherten Token. Owner und Admins sehen alle Mitglieder bei allen Anbietern, ein Mitglied sieht nur die eigene Nutzung.
- **CSV exportieren** lädt die Nutzung des Zeitraums herunter.
- **Guthaben lesen.** In Tarifen mit Rediacc AI zeigen der Kontostand und die Guthabenpakete, was gewährt wurde, wann jedes Paket abläuft und in welchem Zustand es ist (aktiv, abgelaufen oder erstattet). Ein niedriger Stand wird markiert, Guthaben wird über den Support aufgeladen. Ist Rediacc AI für die Organisation abgeschaltet oder für alle pausiert, weist die Seite darauf hin.

Auch die Nutzung mit den eigenen Anbieterschlüsseln der Organisation wird hier gemeldet, unabhängig davon, ob der Tarif Rediacc-AI-Guthaben enthält.
