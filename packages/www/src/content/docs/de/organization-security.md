---
title: "Organisationssicherheit"
description: "Zeigt, welche Mitglieder Zwei-Faktor-Authentifizierung nutzen, schreibt sie für die ganze Organisation vor und stellt ein gesperrtes Mitglied wieder her."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 13.2
language: de
sourceHash: "2f543883188c8ce5"
sourceCommit: "e9636003f5fe29386f92d4d7aa9e2dfd368212ec"
---

# Organisationssicherheit

Die Seite Org-Sicherheit im Portal legt Schutzmaßnahmen fest, die für alle Mitglieder einer Organisation gelten. Diese Seite behandelt den Zwei-Faktor-Status der Mitglieder und die organisationsweite Zwei-Faktor-Pflicht.

## Zwei-Faktor-Status der Mitglieder

Inhaber und Admins sehen auf der Seite Team eine Spalte 2FA. Jedes Mitglied zeigt TOTP, Passkey oder Keine, und der Filter Ohne 2FA listet nur die Mitglieder, die keines von beiden haben. Wer weder Inhaber noch Admin ist, sieht die Spalte nicht, und die Mitgliederabfrage lässt das Feld weg.

Ein Passkey, der an eine beliebige Config-Identität des Mitglieds gebunden ist, zählt wie eine Authenticator-App als zweiter Faktor.

## Backup-Codes

Nachdem die 2FA-Einrichtung die Backup-Codes angezeigt hat, hält die Schaltfläche Codes gespeichert fest, dass das Mitglied sie aufbewahrt hat. Werden die Codes neu erzeugt, entfällt die Bestätigung. Die Zeile Backup-Codes sind gespeichert in der Sicherheits-Checkliste folgt dieser Bestätigung. Siehe [Kontosicherheit & API](/de/docs/account-security).

## Zwei-Faktor-Pflicht

Inhaber oder Admin aktiviert auf der Seite Org-Sicherheit die Option Zwei-Faktor-Authentifizierung verlangen. Für die Änderung braucht es drei Dinge:

- Die ausführende Person hat selbst 2FA aktiviert. Ohne sie wird die Anfrage abgelehnt.
- Eine erhöhte Sitzung.
- Eine Übergangsfrist von 1 bis 30 Tagen, standardmäßig 14. Eine spätere Änderung der Frist verschiebt eine laufende Deadline nicht.

Beim Aktivieren ergibt sich die Deadline aus dem Zeitpunkt der Aktivierung plus der Übergangsfrist, und die Seite zeigt dieses Datum vor der Bestätigung an. Eine Organisation, die die Einstellung nie geändert hat, hat die Pflicht ausgeschaltet.

Jede Änderung schreibt ein Ereignis `org.security.setting_changed` mit altem und neuem Wert.

## Übergangsfrist und Sperre

Jedes Mitglied ohne 2FA befindet sich in einem von drei Zuständen:

| Zustand | Bedeutung |
|---|---|
| Konform | Hat TOTP oder einen Passkey, oder ist Inhaber. |
| Übergangsfrist | Hat keines von beiden, und die Deadline ist noch nicht erreicht. |
| Gesperrt | Hat keines von beiden, und die Deadline ist verstrichen. |

Wer nach dem Einschalten der Pflicht beitritt, erhält die volle Übergangsfrist ab dem Beitrittstag. Inhaber werden nie gesperrt.

Die Sperre gilt nur für diese eine Organisation. Mitgliedschaft, Teams und Daten bleiben erhalten, und dieselbe Person behält vollen Zugriff in Organisationen ohne Zwei-Faktor-Pflicht. Ein gesperrtes Mitglied wird bei jeder Anfrage für die Organisation mit `ORG_TWO_FACTOR_REQUIRED` abgewiesen: Portalseiten, Configs, API-Token und Agent-Freigaben. Anmeldung, Kontoeinstellungen, 2FA-Einrichtung, die Organisationsliste, der Organisationswechsel und das Verlassen der Organisation bleiben verfügbar.

Im Portal sieht ein gesperrtes Mitglied einen Einrichtungsbildschirm mit Link zu den Kontoeinstellungen. In der CLI bricht der Befehl mit einer Zeile ab, die Organisation und Einrichtungs-URL nennt.

## Erinnerungs-Mails

Mitglieder ohne 2FA erhalten eine Mail, wenn die Pflicht eingeschaltet wird, und erneut 7, 3 und 1 Tag vor der Deadline. Bei einer Übergangsfrist von höchstens 7 Tagen entfallen die Mail beim Einschalten und die Erinnerungen, die vor dem Einschalten lägen: Die erste Mail ist die für das Zeitfenster, in das das Einschalten fällt, also die 7-Tage-Erinnerung bei 4 bis 7 Tagen Frist, die 3-Tage-Erinnerung bei 2 bis 3 Tagen und die 1-Tag-Erinnerung bei 1 Tag. Nach der Deadline folgt eine Sperrmitteilung. Inhaber und Admins erhalten zur Deadline eine Zusammenfassung mit den gesperrten Mitgliedern. Jede Mail wird nur einmal verschickt.

## Zugriff wiederherstellen

Ein gesperrtes Mitglied aktiviert in den Kontoeinstellungen TOTP oder fügt einen Passkey hinzu. Der Zugriff kehrt mit der nächsten Anfrage zurück, ohne erneute Anmeldung. Token und Agent-Freigaben des Mitglieds funktionieren im selben Moment wieder.

Ein Inhaber einer Organisation mit Zwei-Faktor-Pflicht kann seine eigene 2FA nicht deaktivieren. Zuerst die Pflicht ausschalten.

Beim Ausschalten der Pflicht wird die Deadline gelöscht.
