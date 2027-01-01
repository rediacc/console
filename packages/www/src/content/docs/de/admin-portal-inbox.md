---
title: Kontakt-, Feedback- und Newsletter-Verwaltung
description: Wie Root-Administratoren Kontaktnachrichten, CLI-Feedbackberichte, Newsletter-Abonnenten und Lead-Magnet-Downloads prüfen.
category: Guides
tags:
  - account
subcategory: account
order: 16.2
language: de
sourceHash: "620f3d489658f3e2"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Kontakt-, Feedback- und Newsletter-Verwaltung

Diese Seiten unter **/account/admin** sind nur für Root zugänglich und sammeln, was Besucher und Nutzer einsenden.

## Kontakt

| Seite | Pfad | Zweck |
|---|---|---|
| Overview | `/account/admin/contact` | Zahl der Kontaktformular-Einsendungen: insgesamt, in den letzten sieben Tagen und nach Betreff |
| Submissions | `/account/admin/contact/submissions` | Jede Nachricht mit Name, Betreff, Quelle und Sprache. Nach Status (new, read, replied, archived) und Betreff filtern. Status setzen oder Nachricht löschen |

## Feedback

Feedback kommt vom Befehl `rdc feedback`.

| Seite | Pfad | Zweck |
|---|---|---|
| Overview | `/account/admin/feedback` | Unterschiedliche Fingerprints und Gesamtzahl der Vorkommen, mit Link zu den Berichten |
| Reports | `/account/admin/feedback/reports` | Berichte nach Fingerprint gruppiert, mit Befehl, Fehler, Vorkommen, Meldern, Organisationen, Versionen sowie erstem und letztem Auftreten. Hier ändern Sie den Status einer Gruppe. Eine behobene Gruppe hält die Version fest, die den Fehler behoben hat |

## Newsletter

| Seite | Pfad | Zweck |
|---|---|---|
| Growth | `/account/admin/newsletter` | Abonnenten nach Quelle, Konversionsrate und Lead-Magnet-Downloads |
| Subscribers | `/account/admin/newsletter/subscribers` | Abonnenten mit Quelle, Sprache und Status (pending, confirmed oder unsubscribed). Nach Status oder Quelle filtern und Abonnenten löschen |
| Lead magnets | `/account/admin/newsletter/lead-magnets` | Downloads der geschützten Website-Ressourcen, mit Magnet und Datum |

## Verwandte Themen

- [Admin-Portal](/de/docs/admin-portal)
- [Partner-Verwaltung](/de/docs/admin-portal-partners)
