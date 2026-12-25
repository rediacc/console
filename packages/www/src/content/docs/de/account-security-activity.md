---
title: Aktivität, Sitzungen und Einstellungen
description: Anmeldesitzungen und Kontoereignisse prüfen sowie Profil, Passwort und Zwei-Faktor-Einstellungen verwalten.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.1
language: de
sourceHash: "26539a11dfb215b1"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Aktivität, Sitzungen und Einstellungen

Zwei Portalseiten decken die persönliche Sicherheit ab: Die Seite Activity zeigt, wer was von wo aus getan hat, und die Kontoeinstellungen enthalten die Anmeldedaten.

## Aktivität und Sitzungen

Die Seite Activity unter **/account/activity** listet jede angemeldete Sitzung mit IP-Adresse und Gerät auf.

- **Widerrufen** beendet eine Sitzung.
- **Revoke other sessions** beendet alle außer der aktuellen.

Unter den Sitzungen steht der Ereignisverlauf mit Typfilter, Quelle und Akteur jedes Ereignisses sowie **Details anzeigen** für den vollständigen Eintrag.

Der Verlauf kennt zwei Bereiche. „Personal“ zeigt nur die eigenen Ereignisse des Mitglieds. „Organization“ zeigt Ownern und Admins die Ereignisse aller Mitglieder, und eine Bereichsauswahl schränkt sie auf das aktuelle Team oder auf alle Teams ein.

`rdc` trägt seine Befehle auf Maschinen in diesen Verlauf ein. Ein solches Ereignis enthält die Namen von Maschine und App, den Befehl, sein Ergebnis und nach einem Fehler einen Fehlertext. Es wird drei Monate aufbewahrt. Auf [einem eigenen Account-Server](/de/docs/on-premise) werden sie so lange aufbewahrt wie dessen übrige Ereignisse.

## Kontoeinstellungen

Der Reiter Account im Einstellungsdialog unter **/account/settings** enthält die Anmeldedaten. Eine Sicherheitsübersicht zeigt die Zahl der aktiven Sitzungen und das letzte Sicherheitsereignis mit einem Link zu Activity.

- **Profil.** Firmenname und Konto-E-Mail. Eine Änderung der E-Mail-Adresse wird per Mail bestätigt.
- **Anzeigename.** Eine Änderung wird mit einer Begründung eingereicht und wirkt, sobald ein Administrator sie genehmigt. Bei einer ausstehenden oder abgelehnten Anfrage erscheint die zugehörige Notiz.
- **Passwort.** Das aktuelle Passwort ändern oder eines festlegen, wenn sich das Konto bisher nur per Magic Link anmeldet.
- **Zwei-Faktor-Authentifizierung.** Eine Authenticator-App aktivieren oder durch Bestätigung eines Verifizierungscodes wieder deaktivieren.
- **Feedback-Berichte.** Festlegen, ob Fehlerberichte aus der CLI mit den Admins der Organisation geteilt werden und ob die Konsole anbietet, einen Fehlerbericht zu senden, wenn ein Rediacc-Problem einen Fehler verursacht.

## Verwandte Themen

- [Kontosicherheit & API](/de/docs/account-security)
- [Kontoverwaltung](/de/docs/account-management)
