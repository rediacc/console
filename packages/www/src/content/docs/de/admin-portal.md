---
title: Admin-Portal
description: Wofür die Root-Seiten des Rediacc-Admin-Portals da sind, vom Dashboard und den Abonnements bis zu Kunden, KI-Guthaben und Rechnungen.
category: Guides
tags:
  - account
subcategory: account
order: 16
language: de
sourceHash: "baa85db010a4abe1"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Admin-Portal

Das Admin-Portal ist der Root-Bereich des Webportals unter **/account/admin**. Es richtet sich an den Betreiber eines Account-Servers: Rediacc für den gehosteten Dienst oder den Root einer On-Premise-Installation, die dieselben Seiten ausliefert. Kunden und Partner sehen es nie. Diese Seite behandelt die Verwaltung von Installation, Abonnements und Kunden. Die Partner-Verwaltung sowie die Seiten für Kontakt, Feedback und Newsletter haben eigene Seiten.

## Installation und Abonnements

| Seite | Pfad | Zweck |
|---|---|---|
| Dashboard | `/account/admin` | Kunden, Abonnements und Maschinen, Abonnements nach Plan und Status sowie die jüngsten Maschinenaktivierungen. Die erste Anlaufstelle, um den Zustand des Dienstes zu prüfen |
| Activity | `/account/admin/activity` | Ereignisprotokoll der gesamten Installation. Nach Kategorie, Typ, Kunden-ID und Abonnement-ID filtern und mit **View details** ein Ereignis öffnen |
| Subscriptions | `/account/admin/subscriptions` | Jedes Abonnement mit Kunde, Plan, Status, Maschinenzahl und Ablauf. Suchen, filtern, **View**, **Create New** und löschen |
| New subscription | `/account/admin/subscriptions/new` | Ein Abonnement von Hand ausstellen für einen Abschluss außerhalb des Checkouts: Kunden-E-Mail oder -ID, Typ (Abonnement, Testphase oder unbefristet), maximale Aktivierungen und optionales Ablaufdatum |
| Subscription detail | `/account/admin/subscriptions/:id` | Plan, Funktionen, Ressourcenlimits, monatliche Ausstellungszähler und aktivierte Maschinen mit letztem Check-in. **Edit** ändert Limits, **Delete** entfernt das Abonnement |

## Kunden und Support

Die Kundenseite unter **/account/admin/customers/:id** zeigt Registrierungsdaten, Rolle und Abonnements. **Unlock Account** hebt eine Anmeldesperre auf. Die Konsolen-Audit-Einstellung macht den Audit-Verlauf eines Kunden ab einem gewählten Datum unabhängig vom Plan sichtbar.

Die Seite unter **/account/admin/name-changes** prüft Anfragen von Mitgliedern zur Änderung des Anzeigenamens. **Approve** übernimmt den Namen sofort. **Reject** erfordert eine Notiz, die das Mitglied sieht.

## KI-Guthaben

Die Seite unter **/account/admin/ai-credits** steuert den Rediacc-KI-Dienst.

1. Mit dem globalen Schalter pausieren oder aktivieren Sie die KI für alle Organisationen.
2. Pro Organisation lesen Sie das Guthaben ab und nutzen **Block AI** oder **Unblock AI**.
3. Mit **Grant credits** fügen Sie ein Kontingent mit Betrag, Zahlungsreferenz und Ablauf in Monaten hinzu. Ein Kontingent lässt sich erstatten.

## Rechnungen

Die Seite unter **/account/admin/invoices** archiviert die Rechnungen aller Kunden, mit Rechnungsanzahl, bezahlten Rechnungen und Umsatz. Suchen Sie nach Rechnungsnummer, filtern Sie nach Status (paid, open, void oder uncollectible) und erzeugen Sie mit **Regenerate PDF** ein Dokument neu.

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
