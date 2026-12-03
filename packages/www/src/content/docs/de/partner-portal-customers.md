---
title: Partner-Kunden, Deals und Angebote
description: Wie Partner Kunden und Evaluierungslizenzen verwalten, Deals registrieren und Kundenangebote erstellen.
category: Guides
tags:
  - account
subcategory: account
order: 15.1
language: de
sourceHash: "6a8cec7bd6e668fa"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Partner-Kunden, Deals und Angebote

Diese Seiten unter **/account/partner** decken die kommerzielle Arbeit eines Partners ab: Kunden, Evaluierungen, registrierte Deals und Angebote.

## Kunden

Die Seite unter **/account/partner/customers** listet die Organisationen auf, die der Partner verwaltet, durchsuchbar nach Unternehmen oder Kontakt.

1. Wählen Sie **Add customer** und geben Sie das Unternehmen, einen Kontaktnamen und optional eine Kontakt-E-Mail ein.
2. Das Hinzufügen sendet keine E-Mail. Der Kontakt erhält einen Anmeldelink, wenn das erste Angebot ausgestellt wird.
3. Eine fehlende Kontakt-E-Mail lässt sich einmalig in der Liste ergänzen.

Ein Kunde gehört nur zu einem Partner.

## Evaluierungslizenzen

Die Kundenseite unter **/account/partner/customers/:id** zeigt Kontaktdaten und Evaluierungslizenzen.

- **Send login link** sendet dem Kunden per E-Mail einen Anmeldelink.
- **Issue eval license** erstellt eine Evaluierung für eine gewählte Zahl von Tagen, bis zu einem Maximum. Jeder Kunde hat eine aktive Lizenz, und der Partner hat ein Limit für gleichzeitige.
- Jede Lizenz lässt sich herunterladen, erneut per E-Mail senden oder widerrufen. Der Widerruf beendet den Zugang des Kunden.

Kunden sehen Evaluierungen auf dem Reiter Trials, der unter [Abonnement & Lizenzierung](/de/docs/subscription-licensing) beschrieben ist.

## Deals

Die Registrierung eines Deals schützt die Marge des Partners bei einer Opportunity für 90 Tage, sobald der Deal genehmigt ist.

1. Öffnen Sie **/account/partner/deals/new**.
2. Wählen Sie einen vorhandenen Kunden oder geben Sie einen neuen ein (Unternehmen und Domain).
3. Geben Sie Wert und Währung, ein erwartetes Abschlussdatum, das weit genug in der Zukunft liegt, und eine Beschreibung ein. Verlängerungen lassen sich nicht als neue Deals registrieren.
4. Reichen Sie ihn zur Genehmigung ein.

Die Liste unter **/account/partner/deals** zeigt Nummer, Kunde, Wert, Status und Schutzfenster, filterbar nach Status. Eine Deal-Seite unter **/account/partner/deals/:id** zeigt die Beschreibung, die Status-Zeitleiste, das Schutzfenster und verknüpfte Angebote. Solange der Deal genehmigt ist und im Fenster liegt, gilt der Rabatt für registrierte Deals auf verknüpfte Angebote. **Mark won** und **Mark lost** funktionieren nur, solange das Fenster offen ist.

## Angebote

Die Seite unter **/account/partner/offers** listet Kundenvorschläge mit Angebotsnummer, Status und letzter Aktualisierung auf. **New offer** nimmt einen Namen und einen Kunden. Eine Zeile lässt sich öffnen, duplizieren, nach der Ausstellung archivieren oder als Entwurf löschen.

Der Builder unter **/account/partner/offers/:id** hat Abschnitte für Einrichtung, Kapazität, Funktionen, Schulung, Support, Migration, Wiederherstellung, Sicherheit, Freischaltungen und Rabatt, und `/account/partner/offers/:id/:section` öffnet einen davon. Änderungen werden automatisch gespeichert, und ein registrierter Deal wird im Rabatt-Abschnitt verknüpft. **Issue quote** friert einen Snapshot ein, vergibt eine Angebotsnummer und macht das Angebot schreibgeschützt.

Der Vorschlag unter **/account/partner/offers/:id/proposal** ist die Ansicht für den Kunden. **Download PDF** erzeugt das Dokument zum Versand.

## Verwandte Themen

- [Partner-Portal](/de/docs/partner-portal)
- [Partner-Verwaltung](/de/docs/admin-portal-partners)
