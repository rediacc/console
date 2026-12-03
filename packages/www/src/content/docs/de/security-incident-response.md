---
title: "Reaktion auf Sicherheitsvorfälle"
description: "Wie Rediacc mit eigenen Sicherheitsvorfällen umgeht: die gestuften Kundenmitteilungen, die Felder nach DSGVO Art. 33 Abs. 3, der Meldeweg nach dem CRA und was Kunden erhalten."
category: "Legal"
tags:
  - security
  - compliance
subcategory: foundations
order: 10
language: de
sourceHash: "5872c4e2491707fc"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

Diese Seite beschreibt, was geschieht, wenn Rediacc selbst einen Sicherheitsvorfall hat, etwa eine Kompromittierung der eigenen Systeme oder eine aktiv ausgenutzte Schwachstelle in seinen Produkten. Vorfälle in den eigenen Repositories eines Kunden muss der Kunde selbst untersuchen und melden, und Rediacc stellt die Werkzeuge für die Beweise bereit ([Reaktion auf Vorfälle](/de/docs/incident-response)). Meldungen von Schwachstellen von außen folgen der [Offenlegungsrichtlinie](/de/docs/security-disclosure-policy).

## Stufen

Jeder Vorfall hat eine Uhr, die startet, wenn Rediacc davon Kenntnis erhält. Informationen werden in Stufen freigegeben, weil das ganze Bild am ersten Tag selten bekannt ist und DSGVO Art. 33 Abs. 4 eine schrittweise Bereitstellung der Informationen erlaubt.

| Stufe | Fällig | Inhalt |
|---|---|---|
| Frühwarnung | Innerhalb von 24 Stunden | Was bisher bekannt ist und ob böswillige Handlungen vermutet werden |
| Meldung | Innerhalb von 72 Stunden | Die Art des Vorfalls, eine erste Bewertung und die ergriffenen Maßnahmen |
| Abschlussbericht | Innerhalb eines Monats nach der Meldung, 14 Tage nachdem bei einer aktiv ausgenutzten Schwachstelle eine korrigierende oder abmildernde Maßnahme verfügbar ist | Eine ausführliche Beschreibung, die Ursache und die angewandten und laufenden Maßnahmen |

## Felder nach Art. 33 Abs. 3

Jede Stufe trägt die vier Punkte aus DSGVO Art. 33 Abs. 3:

1. Die Art der Verletzung, mit den Kategorien und der ungefähren Zahl der betroffenen Personen und Datensätze.
2. Name und Kontaktdaten der Kontaktstelle.
3. Die wahrscheinlichen Folgen.
4. Die ergriffenen oder vorgeschlagenen Maßnahmen, einschließlich Maßnahmen zur Abmilderung nachteiliger Auswirkungen.

Ein noch nicht bekannter Wert wird als solcher gekennzeichnet, mit dem Datum, bis zu dem er vorliegt.

## Was Kunden erhalten

Betrifft ein Vorfall eine Organisation:

- Jede Stufe kommt als Portal-Hinweis und E-Mail an die Owner, Admins und den Sicherheitskontakt. Benachrichtigungseinstellungen gelten nicht, weil dies Sicherheitsmitteilungen sind.
- Ein Portal-Banner verlinkt auf die Vorfallseite, die jede veröffentlichte Stufe zeigt.
- Jede Stufe bietet ein STIX-2.1-Bundle mit den Kompromittierungsindikatoren für Sicherheitswerkzeuge.

Eine nicht betroffene Organisation erhält nichts. Owner und Admins legen den Sicherheitskontakt im Portal fest.

## Behördliche Meldung

- **DSGVO.** Ist Rediacc Auftragsverarbeiter, informiert die gestufte Mitteilung den Verantwortlichen unverzüglich (Art. 33 Abs. 2), und der Verantwortliche entscheidet über die Meldung an seine Behörde. Ist Rediacc Verantwortlicher, meldet es der zuständigen Aufsichtsbehörde möglichst binnen 72 Stunden (Art. 33 Abs. 1).
- **Cyber Resilience Act.** Ab dem 11. September 2026 verlangt Art. 14 der Verordnung (EU) 2024/2847 von einem Hersteller, eine aktiv ausgenutzte Schwachstelle oder einen schwerwiegenden Vorfall dem benannten CSIRT und der ENISA über die zentrale Meldeplattform zu melden, in denselben Schritten nach 24 Stunden, 72 Stunden und dem Abschluss. Ein Vorfalldatensatz speist sowohl die Kundenmitteilung als auch die Meldung.

## Einen vermuteten Vorfall melden

Wer einen Vorfall vermutet, der Rediacc betrifft, einschließlich eines Kunden, der unerwartetes Verhalten einer Rediacc-Komponente sieht, schreibt an [security@rediacc.com](mailto:security@rediacc.com).

## Verwandte Themen

- [Richtlinie zur Offenlegung von Schwachstellen](/de/docs/security-disclosure-policy)
- [Reaktion auf Vorfälle](/de/docs/incident-response)
- [Vorfallberichte](/de/docs/incident-reports)
