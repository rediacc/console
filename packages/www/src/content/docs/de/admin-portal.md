---
title: Admin-Portal
description: Wofür jede Seite des Rediacc-Admin-Portals dient, vom Dashboard und den Abonnements bis zu Partnern, Angeboten und dem Fragenkatalog.
category: Guides
tags:
  - account
subcategory: account
order: 16
language: de
sourceHash: "bc5fd4d3fe00da96"
sourceCommit: "867582c249fd917dd766a955c238a4996da14ce3"
---

# Admin-Portal

Das Admin-Portal ist der Root-Teil des Web-Portals, unter **/account/admin**. Es ist für den Betreiber eines Account-Servers gedacht: Rediacc selbst beim gehosteten Dienst oder der Root einer On-Premise-Installation, die dieselben Seiten bereitstellt. Kunden und Partner sehen es nie.

Jeder Abschnitt unten ist eine Seite, mit ihrem Zweck und ihren wichtigsten Aktionen. Delegierungszertifikate, On-Premise-Zertifikate, Sicherheitsvorfälle, die Verwaltung des Konfigurationsspeichers und die Versionsrichtlinie haben eigene Dokumentationen: siehe [Lizenz-Chain & Delegation](/de/docs/license-chain), [On-Premise-Installation](/de/docs/on-premise), [Reaktion auf Sicherheitsvorfälle](/de/docs/security-incident-response), [Konfigurationsspeicher](/de/docs/config-storage) und [Release-Kanäle](/de/docs/release-channels).

## Admin-Dashboard

Das Dashboard unter **/account/admin** zeigt den Zustand der Installation auf einen Blick: Gesamtzahl der Kunden, Abonnements und Maschinen, Design-Partner, Abonnements nach Plan und nach Status sowie die jüngsten Maschinenaktivierungen. Es ist die erste Anlaufstelle, um zu prüfen, ob der Dienst gesund ist.

## Aktivität

Die Aktivitätsseite unter **/account/admin/activity** ist das installationsweite Ereignisprotokoll. Filter grenzen es nach Kategorie, Typ, Kunden-ID und Abonnement-ID ein. Jede Zeile zeigt Kunde, Abonnement, Akteur und Quelle, und **Details anzeigen** öffnet das vollständige Ereignis. Sie beantwortet, wer was wann getan hat.

## Abonnements

Die Abonnementseite unter **/account/admin/subscriptions** listet jedes Abonnement mit Kunde, Organisation, Plan, Status, Maschinenzahl und Ablaufdatum. Suchen Sie nach E-Mail oder ID und filtern Sie nach Plan und Status. **Anzeigen** öffnet ein Abonnement, **Neu erstellen** startet ein manuelles, und ein Abonnement lässt sich aus der Liste löschen.

## Abonnement erstellen

Das Formular unter **/account/admin/subscriptions/new** stellt ein Abonnement von Hand aus, für Abschlüsse außerhalb des Self-Service-Checkouts. Es verlangt die E-Mail oder ID des Kunden, einen Typ (Abonnement, Test oder unbefristet), die maximale Zahl der Aktivierungen und optional ein Ablaufdatum.

## Abonnement-Details

Die Seite unter **/account/admin/subscriptions/:id** zeigt ein Abonnement: Planinformationen, Funktionen und Ressourcenlimits, die monatlichen Zähler der Repo-Lizenzausstellung und die aktivierten Maschinen mit ihrem letzten Check-in. **Bearbeiten** ändert die Limits, **Löschen** entfernt das Abonnement.

## Kundendetails

Die Seite unter **/account/admin/customers/:id** zeigt Registrierungsdaten, Rolle und Abonnements eines Kunden. Außerdem bietet sie zwei Support-Aktionen. **Konto entsperren** hebt eine Anmeldesperre auf, und die Audit-Einstellung der Konsole macht den Audit-Verlauf eines Kunden ab einem gewählten Datum sichtbar, unabhängig vom Plan.

## KI-Guthaben

Die Seite unter **/account/admin/ai-credits** steuert den Dienst Rediacc AI. Der globale Schalter pausiert oder setzt die KI für alle Organisationen fort. Pro Organisation zeigt die Seite den Kontostand, **KI sperren** und **KI entsperren** steuern den Zugriff, und **Guthaben gewähren** fügt ein Paket mit Betrag, Zahlungsreferenz und Ablauf in Monaten hinzu. Ein Paket kann erstattet werden.

## Rechnungen

Die Seite unter **/account/admin/invoices** archiviert die Rechnungen aller Kunden. Die Summen zeigen Rechnungsanzahl, bezahlte Rechnungen und Umsatz. Suche nach Rechnungsnummer, Filter nach Status (bezahlt, offen, storniert oder uneinbringlich), und **PDF neu erzeugen** baut ein Rechnungsdokument neu auf.

## Kontakt-Übersicht

Die Seite unter **/account/admin/contact** zählt die Einsendungen des Kontaktformulars: Gesamtzahl, die letzten sieben Tage und eine Aufschlüsselung nach Betreff. Sie ist die Zusammenfassung über der Liste der Einsendungen.

## Kontakt-Einsendungen

Die Seite unter **/account/admin/contact/submissions** listet jede Nachricht des Kontaktformulars der Website mit Name, Betreff, Quelle und Sprache. Die Filter decken Status (neu, gelesen, beantwortet, archiviert) und Betreff ab, und eine Einsendung lässt sich mit ihrem Status versehen oder löschen.

## Feedback-Übersicht

Die Seite unter **/account/admin/feedback** fasst die mit dem Befehl `rdc feedback` gesendeten Meldungen zusammen: die Zahl der unterschiedlichen Fingerprints und die Gesamtzahl der Vorkommen, mit einem Link zu den Meldungen.

## Feedback-Meldungen

Die Seite unter **/account/admin/feedback/reports** listet Meldungen nach Fingerprint gruppiert, mit Befehl, Fehler, Vorkommen, Meldenden, Organisationen, Versionen sowie erstem und letztem Auftreten. Der Status einer Gruppe wird hier geändert, und eine behobene Gruppe hält die Version fest, die den Fehler behoben hat.

## Newsletter

Die Seite unter **/account/admin/newsletter** berichtet über das Newsletter-Wachstum: Abonnenten nach Quelle, Konversionsrate und Downloads von Lead-Magneten.

## Newsletter-Abonnenten

Die Seite unter **/account/admin/newsletter/subscribers** listet Abonnenten mit Quelle, Sprache und Status (ausstehend, bestätigt oder abgemeldet). Filtern Sie nach Status oder Quelle und löschen Sie einen Abonnenten.

## Lead-Magnete

Die Seite unter **/account/admin/newsletter/lead-magnets** listet die Downloads der geschützten Ressourcen der Website, mit Lead-Magnet und Datum.

## Root-API-Token

Die Seite unter **/account/admin/root-tokens** erstellt Token mit Root-Scope, mit denen ein Agent von einer gebundenen IP aus als Root handeln kann, abgesichert durch eine TOTP-Sitzung. Ein Token hat einen Namen und eine Ablaufzeit in Tagen. Das Secret wird einmalig bei der Erstellung angezeigt, und eine Obergrenze für aktive Token bedeutet, dass erst eines widerrufen werden muss, bevor ein weiteres erstellt wird. Die Tabelle zeigt gebundene IP, letzte Nutzung und Ablauf, und **Widerrufen** beendet ein Token.

## Partner

Die Seite unter **/account/admin/partners** ist die Liste der aktiven Partner mit Firma, Stufe und Beitrittsdatum, filterbar nach Stufe und Status. Ein Klick auf eine Zeile führt zu den Partner-Details.

## Partner-Details

Die Seite unter **/account/admin/partners/:id** verwaltet einen Partner. **Stufe aktualisieren** vergibt eine Stufe, und die wirksame Stufe fällt auf „Registered“ zurück, wenn ab Silver keine zwei gültigen Zertifikate vorliegen. Die Seite enthält außerdem Sperren und Reaktivieren, die Freigabe des Eintrags im öffentlichen Verzeichnis, Überschreibungen der Limits für Evaluierungslizenzen, die Compliance-Checkliste, Mitglieder, Zertifikate (mit Widerruf) und Deals.

## Partner-Bewerbungen

Die Seite unter **/account/admin/partner-applications** ist die Warteschlange der Bewerbungen für das Programm. **Prüfen** zeigt die Angaben des Bewerbers. **Genehmigen** legt die Partnerorganisation an und sendet dem Bewerber per E-Mail einen Anmeldelink, **Ablehnen** verlangt eine Begründung, die der Bewerber sieht.

## Partner-Deals

Die Seite unter **/account/admin/partner-deals** ist die Warteschlange der registrierten Deals. Eine Domain, die mehrere Partner registriert haben, wird als Konflikt markiert. **Genehmigen** startet die 90-tägige Schutzfrist, **Ablehnen** verlangt eine Begründung, und ein ausgestelltes Angebot zeigt seinen Gewährungsstatus mit **Manuell gewähren**, wo nötig.

## Partner-Angebote

Die Seite unter **/account/admin/partner-quotes** listet ausgestellte Angebote aller Partner mit Kunde, Gesamtvertragswert, Marge und Gültigkeit, filterbar nach Partner und danach, ob die Lizenz gewährt wurde.

## Partner-Angebotsdetails

Die Seite unter **/account/admin/partner-quotes/:id** zeigt die Zusammenfassung des Vorschlags, die Partner-Wirtschaftlichkeit, den verknüpften Deal und den Kunden. **Zahlung erfassen und Lizenz gewähren** stuft das Abonnement des Kunden auf die angebotene Edition hoch, sobald die Zahlung eingegangen ist. Die Gewährung lässt sich nicht rückgängig machen, und eine aktive Evaluierungslizenz wird abgelöst.

## Fragenkatalog

Die Seite unter **/account/admin/question-bank** verwaltet die Prüfungsfragen der Zertifizierung nach Track, Thema und Schwierigkeit. Fragen werden mit Antwortoptionen, richtiger Antwort und Erklärung angelegt und bearbeitet. **Deaktivieren** nimmt eine Frage aus neuen Prüfungen, ohne sie zu löschen, sodass frühere Versuche weiterhin aufgelöst werden.

## Partner-Zertifikate

Die Seite unter **/account/admin/certificates** listet die Zertifizierungen aller Partner, filterbar nach Partner. **Widerrufen** entzieht dem Inhaber ein Zertifikat sofort.

## Katalogversionen

Die Seite unter **/account/admin/catalog-versions** listet die veröffentlichten Kataloge des Angebotserstellers. **Anzeigen** zeigt den Inhalt einer Version, und ein neuer Katalog wird veröffentlicht, indem sein JSON eingefügt wird, das vor dem Speichern validiert wird.

## Evaluierungsüberwachung

Die Seite unter **/account/admin/evals** überwacht die von Partnern ausgestellten Evaluierungslizenzen, mit Partner, Kunde, Plan sowie Ausstellungs- und Ablaufdatum. Die Filter decken den Status und Lizenzen ab, die innerhalb von sieben Tagen ablaufen. **Widerrufen** beendet eine Evaluierung, setzt das Test-Abonnement des Kunden aus und gibt einen der Evaluierungsplätze des Partners frei.

## Anträge auf Namensänderung

Die Seite unter **/account/admin/name-changes** prüft die Änderungen des Anzeigenamens, die Mitglieder beantragen. **Genehmigen** aktualisiert den Namen sofort, **Ablehnen** verlangt eine Notiz mit der Begründung.
