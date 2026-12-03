---
title: Partner-Verwaltung
description: Wie Root-Administratoren Partner, Bewerbungen, Deals, Angebote, Zertifikate, Prüfungen und Evaluierungslizenzen verwalten.
category: Guides
tags:
  - account
subcategory: account
order: 16.1
language: de
sourceHash: "0e63445d25b10fe0"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Partner-Verwaltung

Diese Seiten unter **/account/admin** sind nur für Root zugänglich und steuern das Partnerprogramm. Die Partnerseite beschreibt das [Partner-Portal](/de/docs/partner-portal).

## Partner und Bewerbungen

| Seite | Pfad | Zweck |
|---|---|---|
| Partners | `/account/admin/partners` | Liste der aktiven Partner mit Unternehmen, Stufe und Beitrittsdatum. Nach Stufe und Status filtern |
| Partner detail | `/account/admin/partners/:id` | **Update tier**, sperren und reaktivieren, Eintrag im öffentlichen Verzeichnis freigeben, Evaluierungslimits überschreiben, Compliance-Checkliste, Mitglieder, Zertifikate und Deals |
| Applications | `/account/admin/partner-applications` | Warteschlange der Beitrittsanfragen. **Review** zeigt Details. **Approve** legt die Partnerorganisation an und sendet einen Anmeldelink per E-Mail. **Reject** erfordert eine Begründung, die der Antragsteller sieht |

Die wirksame Stufe fällt auf Registered zurück, wenn bei Silver oder höher zwei gültige Zertifikate fehlen.

## Deals und Angebote

| Seite | Pfad | Zweck |
|---|---|---|
| Deals | `/account/admin/partner-deals` | Warteschlange registrierter Deals. Eine Domain, die mehrere Partner registriert haben, wird als Konflikt markiert. **Approve** startet das 90-tägige Schutzfenster. **Reject** erfordert eine Begründung. Ein ausgestelltes Angebot zeigt seinen Freischaltstatus mit **Grant manually**, wo nötig |
| Quotes | `/account/admin/partner-quotes` | Ausgestellte Angebote über alle Partner mit Kunde, Gesamtvertragswert, Marge und Gültigkeit. Nach Partner filtern und danach, ob die Lizenz freigeschaltet wurde |
| Quote detail | `/account/admin/partner-quotes/:id` | Zusammenfassung des Vorschlags, Partner-Wirtschaftlichkeit, verknüpfter Deal und Kunde |

Auf der Angebotsdetailseite hebt **Record payment and grant license** das Abonnement des Kunden auf die angebotene Edition an, sobald die Zahlung eingegangen ist. Die Freischaltung lässt sich nicht rückgängig machen, und eine aktive Evaluierungslizenz wird abgelöst.

## Zertifizierung

| Seite | Pfad | Zweck |
|---|---|---|
| Question bank | `/account/admin/question-bank` | Prüfungsfragen nach Track, Thema und Schwierigkeit anlegen und bearbeiten, mit Optionen, richtiger Antwort und Erklärung. **Deactivate** nimmt eine Frage aus neuen Prüfungen und lässt frühere Versuche auswertbar |
| Certificates | `/account/admin/certificates` | Zertifizierungen über alle Partner, nach Partner filterbar. **Revoke** entzieht ein Zertifikat sofort |
| Catalog versions | `/account/admin/catalog-versions` | Veröffentlichte Katalogstände des Angebotsgenerators. **View** zeigt eine Version. Eine neue veröffentlichen Sie, indem Sie ihr JSON einfügen, das vor dem Speichern validiert wird |

## Evaluierungsaufsicht

Die Seite unter **/account/admin/evals** listet von Partnern ausgestellte Evaluierungslizenzen mit Partner, Kunde, Plan sowie Ausstellungs- und Ablaufdatum. Filtern Sie nach Status und nach Lizenzen, die innerhalb von sieben Tagen ablaufen. **Revoke** beendet eine Evaluierung, setzt das Testabonnement des Kunden aus und gibt einen der Evaluierungsplätze des Partners frei.

## Verwandte Themen

- [Admin-Portal](/de/docs/admin-portal)
- [Partner-Portal](/de/docs/partner-portal)
