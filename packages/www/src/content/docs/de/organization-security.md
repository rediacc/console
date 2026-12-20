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
sourceHash: "d1e215c6bfe4cba4"
sourceCommit: "e9636003f5fe29386f92d4d7aa9e2dfd368212ec"
---

# Organisationssicherheit

Die Seite Org-Sicherheit im Portal legt Schutzmaßnahmen fest, die für alle Mitglieder einer Organisation gelten. Diese Seite behandelt den Zwei-Faktor-Status der Mitglieder, die organisationsweite Zwei-Faktor-Pflicht, die Limits für Portalsitzungen, Token, Agent-Grants und unbeaufsichtigte Zeitfenster, die Einladungs-Domains und die verpflichtenden Sicherheitsmails.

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

## Sitzungslimits

Die Karte Limits für Portalsitzungen begrenzt, wie lange eine Portalsitzung besteht:

- **Leerlauf-Timeout.** 15 bis 10.080 Minuten ohne Tastendruck oder Mausbewegung. Das Hintergrund-Polling eines offenen Tabs zählt nicht als Aktivität.
- **Sitzungsdauer.** 1 bis 8.760 Stunden nach der Anmeldung, ob aktiv oder nicht.

Beide Limits sind standardmäßig aus, und ein leeres Feld schaltet eines ab. Wer mehreren Organisationen angehört, unterliegt dem jeweils strengsten Limit aller Organisationen.

Das Portal erneuert seine Sitzung spätestens alle 15 Minuten, und jede Erneuerung prüft beide Limits. Eine Sitzung jenseits eines Limits endet, die Anmeldeseite nennt den Grund (Leerlauf oder Dauer), und ein Ereignis `auth.session.expired` wird geschrieben. CLI-Anmeldungen sind API-Token, für sie gilt daher stattdessen das Token-Limit unten.

## Limits für Token, Grants und unbeaufsichtigten Betrieb

Die Karte Limits für Token, Grants und unbeaufsichtigten Betrieb legt fest, wie lange jede Berechtigung in der Organisation höchstens gilt:

| Limit | Bereich | Standard |
|---|---|---|
| Maximum für API-Token | 1 bis 365 Tage | 365 Tage |
| Jedes API-Token muss ablaufen | an oder aus | aus |
| Maximum für Agent-Grants | 1 bis 30 Tage | 30 Tage |
| Maximum für unbeaufsichtigte Zeitfenster | 0 bis 24 Stunden, 0 ist aus | 24 Stunden |

Eine Anfrage jenseits eines Limits wird mit `ORG_TTL_FLOOR` abgelehnt, das das Maximum nennt: ein API-Token mit zu langer Laufzeit, ein Token ohne Ablauf, während Ablauf verlangt ist, ein Agent-Grant mit zu langer Laufzeit oder ein unbeaufsichtigtes Zeitfenster über dem Maximum. Ein neuer Agent-Grant gilt 7 Tage oder bis zum Maximum, wenn dieses kürzer ist. Ein Maximum von 0 Stunden lehnt jedes unbeaufsichtigte Zeitfenster ab. Ein CLI-Anmeldetoken endet spätestens beim Maximum für API-Token.

Ein gesenktes Limit verkürzt auch bereits Ausgegebenes. Jedes längere API-Token und jeder längere Agent-Grant endet beim neuen Maximum ab jetzt, und ein offenes unbeaufsichtigtes Zeitfenster endet bei seinem Beginn plus dem neuen Maximum. Wird Ablauf verlangt, erhält jedes Token ohne Ablauf ein Ende beim Maximum ab jetzt. Verlängert wird nie etwas.

## Einladungs-Domains

Die Karte Einladungs-Domains begrenzt, wer beitreten kann. Ist eine Liste gesetzt, wird eine Einladung an eine Adresse außerhalb der Liste abgelehnt, ebenso die Annahme einer Einladung mit einer solchen Adresse, jeweils mit `INVITE_DOMAIN_NOT_ALLOWED`.

- `example.com` lässt nur Adressen bei example.com zu.
- `*.example.com` lässt Subdomains wie `eu.example.com` zu, aber weder example.com selbst noch eine Nachahmung wie `example.com.evil.io`.
- Groß- und Kleinschreibung spielt beim Vergleich keine Rolle.

Eine leere Liste lässt jede Domain zu, das ist der Standard. Bestehende Mitglieder außerhalb der Liste bleiben Mitglieder, und Partner-Einladungen werden nicht geprüft.

## Verpflichtende Sicherheitsmails

Fünf Sicherheitsmails sind für jede Person optional: Anmeldung auf neuem Gerät, Gerätecode bestätigt, API-Token erstellt, Sperre nach fehlgeschlagenen Anmeldungen und Sitzung widerrufen. Eine Organisation kann jede davon verpflichtend machen. Ein Mitglied, das sich abgemeldet hat, erhält eine verpflichtende Mail trotzdem, und die Seite Benachrichtigungen zeigt den Schalter gesperrt, mit dem Namen der Organisation, die ihn verlangt. Wer keiner solchen Organisation angehört, behält die eigene Wahl.
