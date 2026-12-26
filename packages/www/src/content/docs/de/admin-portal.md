---
title: Admin-Portal
description: Wofür die Root-Seiten des Rediacc-Admin-Portals da sind, vom Dashboard und den Abonnements bis zu Kunden, KI-Guthaben und Rechnungen.
category: Guides
tags:
  - account
subcategory: account
order: 16
language: de
sourceHash: "7260bc5e08ebd1b7"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Admin-Portal

Das Admin-Portal ist der Root-Bereich des Webportals unter **/account/admin**. Es richtet sich an den Betreiber eines Account-Servers: Rediacc für den gehosteten Dienst oder den Root einer On-Premise-Installation, die dieselben Seiten ausliefert. Kunden und Partner sehen es nie. Diese Seite behandelt die Verwaltung von Installation, Abonnements und Kunden. Die Partner-Verwaltung sowie die Seiten für Kontakt, Feedback und Newsletter haben eigene Seiten.

## Installation und Abonnements

| Seite | Pfad | Zweck |
|---|---|---|
| Dashboard | `/account/admin` | Kunden, Abonnements und Maschinen, Abonnements nach Tarif und Status sowie die jüngsten Maschinenaktivierungen. Die erste Anlaufstelle, um den Zustand des Dienstes zu prüfen |
| Activity | `/account/admin/activity` | Ereignisprotokoll der gesamten Installation. Nach Kategorie, Typ, Kunden-ID und Abonnement-ID filtern und mit **View details** ein Ereignis öffnen |
| Subscriptions | `/account/admin/subscriptions` | Jedes Abonnement mit Kunde, Tarif, Status, Maschinenzahl und Ablauf. Suchen, filtern, **View**, **Create New** und löschen |
| New subscription | `/account/admin/subscriptions/new` | Ein Abonnement von Hand ausstellen: Kunden-E-Mail oder -ID, Typ (Abonnement oder unbefristet), maximale Aktivierungen und optionales Ablaufdatum |
| Subscription detail | `/account/admin/subscriptions/:id` | Tarif, Funktionen, Ressourcenlimits, monatliche Ausstellungszähler und aktivierte Maschinen mit letztem Check-in. **Edit** ändert Limits, **Delete** entfernt das Abonnement |

## Kunden und Support

Die Kundenseite unter **/account/admin/customers/:id** zeigt Registrierungsdaten, Rolle und Abonnements. **Unlock Account** hebt eine Anmeldesperre auf. Die Konsolen-Audit-Einstellung macht den Audit-Verlauf eines Kunden ab einem gewählten Datum unabhängig vom Tarif sichtbar.

Die Seite unter **/account/admin/name-changes** prüft Anfragen von Mitgliedern zur Änderung des Anzeigenamens. **Approve** übernimmt den Namen sofort. **Reject** erfordert eine Notiz, die das Mitglied sieht.

## KI-Guthaben

Die Seite unter **/account/admin/ai-credits** steuert den Dienst Rediacc AI.

1. Mit dem globalen Schalter pausieren oder aktivieren Sie die KI für alle Organisationen.
2. Pro Organisation lesen Sie das Guthaben ab und nutzen **Block AI** oder **Unblock AI**.
3. Mit **Grant credits** fügen Sie ein Kontingent mit Betrag, Zahlungsreferenz und Ablauf in Monaten hinzu. Ein Kontingent lässt sich erstatten.

## Rechnungen

Die Seite unter **/account/admin/invoices** archiviert die Rechnungen aller Kunden, mit Rechnungsanzahl, bezahlten Rechnungen und Umsatz. Suchen Sie nach Rechnungsnummer, filtern Sie nach Status (paid, open, void oder uncollectible) und erzeugen Sie mit **Regenerate PDF** ein Dokument neu. In der Zeile einer offenen Rechnung wird eine Zahlung erfasst, die bei der Bank angekommen ist, ganz oder teilweise, mit Tag und Bankreferenz. In der Zeile einer Rechnung lässt sich auch eine Erstattung erfassen, nachdem das Geld bei der Bank gesendet wurde, mit Betrag, Tag und Grund. Hat ein Partner den Kunden vorgestellt, folgt die Vergütung von selbst. Der Grund entscheidet, ob ein Verkaufsagent die Provision behält.

Die Seite unter **/account/admin/contract-notices** listet Kündigungen und Widerrufe auf. Jede Erklärung zählt ab ihrem Eingang. Ordnen Sie sie einem Konto zu und führen Sie sie aus, oder antworten Sie dem Kunden schriftlich. Nach einem Widerruf zeigt die Seite, wie viel Geld bis zu welchem Tag zurückgeht: Überweisen Sie es bei der Bank und erfassen Sie dann die Erstattung an der Rechnung mit dem Grund „Widerruf“. Eine Erklärung per Brief oder E-Mail wird auf derselben Seite eingetragen.

Die Karte **Nachweis der Annahme** auf derselben Seite findet, was unter einer E-Mail-Adresse angenommen wurde: die Versionen der Nutzungsbedingungen, die E-Mails über neue Bedingungen und die Einwilligungen in unbeaufsichtigte Betriebsarten, jeweils mit dem Tag. Das geht auch nach dem Löschen des Kontos, denn ein gelöschtes Konto lässt sich nur noch über seine Adresse finden. Jede Suche verlangt eine frische Identitätsprüfung, und das Aktivitätsprotokoll hält fest, wer gesucht hat, aber nicht die Adresse.

Zu jeder Rückzahlung entsteht eine Rechnungskorrektur, die der Kunde per E-Mail bekommt. Zu einer zurückgebuchten Zahlung entsteht keine, denn der Preis ist weiter geschuldet. Die Karte **Verkäufe an Unternehmen in der EU** listet die Verkäufe, für die der Kunde die Umsatzsteuer schuldet, nach USt-IdNr., mit dem Abgabetag und einer CSV-Datei. Darunter stehen die Rechnungskorrekturen und die stornierten Rechnungen des Zeitraums.

Die Karte **Service-Gutschriften** erfasst eine Wiederherstellung mit ihren Zeiten, ihrer Ursache und einer möglichen Ausnahme, und berechnet die Gutschrift. Ein Mensch bestätigt sie. Eine Gutschrift wird zuerst mit überfälligen Rechnungen verrechnet, senkt dann die nächsten Rechnungen um jeweils höchstens die Hälfte und wird nie in Geld ausgezahlt. Die vereinbarte Zeit jeder Stufe ist ausgeschaltet, bis dort unsere eigene Zeitmessung dieser Stufe eingetragen ist.

Die Liste **Überfällig** zeigt, was noch offen ist, die Tage seit der Fälligkeit und die letzte Erinnerung, mit **Zahlung eintragen** neben jeder Rechnung.

Zu einer Zahlung können Sie notieren, wer gezahlt hat. War es nicht der Kunde, wählen Sie einen kurzen Grund, und die Zahlung zählt sofort. Geld geht nur auf das Konto zurück, von dem es kam: Das Formular für die Erstattung zeigt es an und fragt nach Ihrer Bestätigung, ein anderes Konto braucht einen Grund. Bei einer Privatperson sind der Name und mindestens die letzten vier Ziffern des Kontos Pflicht, oder ein kurzer Grund, warum die Bank sie nicht zeigt. Wurde eine Rechnung von mehreren Konten bezahlt, geht auf ein Konto nicht mehr zurück, als von ihm kam.

## Länder

Die Seite **Länder** unter **/account/admin/countries** zeigt jedes Land und Gebiet mit dem kostenlosen Tarif, den kostenpflichtigen Tarifen für Unternehmen und für Privatpersonen und ob Partner dort beitreten dürfen. Suchen Sie nach dem Namen, oder zeigen Sie nur gesperrte Orte, noch nicht offene Orte oder wartende Bestellungen. **Details** zeigt alles zu einem Ort und enthält seine Aktionen.

**Land ausschließen** sperrt alles, die kostenpflichtigen Tarife oder die kostenpflichtigen Tarife für Privatpersonen. Wählen Sie bis zu drei Gründe, die Besucher lesen, und schreiben Sie eine Notiz, die nur Root-Benutzer sehen. Vor dem Speichern zeigt das Formular die öffentlichen Worte und wie viele wartende Bestellungen, offene Angebote und laufende Verträge betroffen sind. Es gilt sofort für neue Bestellungen, Angebote und Konten. Laufende Verträge werden nicht berührt. **Wieder öffnen** stellt den Stand davor wieder her.

**Verlauf** zeigt, wer eine Zeile wann und wie geändert hat. Jede Änderung lässt sich zurücknehmen. Ein gesetzlich gesperrter Ort öffnet sich nur mit einem geschriebenen Grund. Jede Änderung verlangt eine frische Identitätsprüfung. Jede Bestellung behält den Stand ihres Landes am Tag der Bestellung.

## Root-API-Token

Die Seite unter **/account/admin/root-tokens** erzeugt Token mit Root-Scope für einen Agenten, der als Root von einer gebundenen IP aus hinter einer TOTP-Sitzung arbeitet.

1. Geben Sie einen Namen und einen Ablauf in Tagen ein und erstellen Sie das Token.
2. Kopieren Sie das Secret. Es wird nur einmal angezeigt.
3. Widerrufen Sie ein ungenutztes Token, bevor Sie ein weiteres erzeugen, wenn das Limit für aktive Token erreicht ist.

Die Tabelle zeigt gebundene IP, letzte Nutzung und Ablauf, und **Revoke** beendet ein Token.

## Verwandte Themen

- [Partner-Verwaltung](/de/docs/admin-portal-partners)
- [Kontakt-, Feedback- und Newsletter-Verwaltung](/de/docs/admin-portal-inbox)
- [Lizenzkette & Delegierung](/de/docs/license-chain)
- [On-Premise-Installation](/de/docs/on-premise)
- [Reaktion auf Sicherheitsvorfälle](/de/docs/security-incident-response)
- [Config Storage](/de/docs/config-storage)
