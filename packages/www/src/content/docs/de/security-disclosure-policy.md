---
title: "Richtlinie zur Offenlegung von Schwachstellen"
description: "Wie man eine Sicherheitslücke in Rediacc meldet: Geltungsbereich, Safe Harbour, Meldeweg und zu erwartende Reaktionszeiten."
category: "Legal"
tags:
  - security
  - compliance
subcategory: foundations
order: 9
language: de
sourceHash: "a05083f327bd078d"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

Rediacc begrüßt Meldungen von Sicherheitslücken in seinen Produkten und Diensten. Diese Richtlinie legt fest, was zum Geltungsbereich gehört, wie man meldet und was ein Melder erwarten kann. Die maschinenlesbare Kontaktdatei liegt unter `/.well-known/security.txt` (RFC 9116).

## Geltungsbereich

Im Geltungsbereich:

- Die `rdc`-CLI und der Maschinen-Orchestrator `renet`.
- Der Account-Server, sein Webportal und seine API.
- Die Rediacc-Websites unter `rediacc.com` und `rediacc.cloud`.
- Release-Artefakte: Binärdateien, Container-Images und Installationsprogramme.

Außerhalb des Geltungsbereichs:

- Befunde, die physischen Zugriff auf eine Maschine oder einen Endpunkt voraussetzen, den der Melder bereits kontrolliert.
- Denial of Service durch Volumen, Spam und Social Engineering von Mitarbeitern.
- Berichte automatisierter Scanner ohne nachgewiesene Auswirkung.
- Schwachstellen in Software von Drittanbietern, die Rediacc unverändert weiterverteilt. Diese gehen an das Upstream-Projekt, eine Kopie ist hier willkommen.

## Wie man meldet

Senden Sie die Meldung an [security@rediacc.com](mailto:security@rediacc.com), wenn möglich auf Englisch, mit:

1. Dem betroffenen Produkt und der Version oder der URL.
2. Den Schritten zur Reproduktion oder einem Proof of Concept.
3. Der erwarteten Auswirkung.
4. Ob das Problem bereits öffentlich oder ausgenutzt ist.
5. Einer Kontaktadresse und ob eine Namensnennung gewünscht ist.

Echte Kundendaten gehören nicht in die Meldung: Ein minimaler Zugriffsnachweis genügt.

## Safe Harbour

Rediacc wird gegen einen Melder, der in gutem Glauben handelt, keine rechtlichen Schritte verfolgen oder unterstützen, das heißt, der Melder:

- Testet nur eigene Konten, Maschinen und Daten oder Assets, die Rediacc gehören.
- Hört beim Nachweis des Problems auf, ohne Daten anderer zu lesen, zu ändern, zu kopieren oder zu löschen.
- Beeinträchtigt den Dienst für andere Benutzer nicht.
- Meldet zügig und hält Einzelheiten bis zum Offenlegungsdatum vertraulich.

Arbeit innerhalb dieser Grenzen gilt als autorisiert, und Rediacc wird das gegenüber Dritten, die nachfragen, bestätigen.

## Reaktionszeiten

| Schritt | Ziel |
|---|---|
| Eingangsbestätigung | 2 Werktage |
| Erste Bewertung, mit Schweregrad | 5 Werktage |
| Statusmeldungen, solange offen | Mindestens alle 14 Tage |
| Lösung oder Entschärfung, kritisches Problem | 14 Tage ab der Bewertung |
| Lösung oder Entschärfung, andere bestätigte Probleme | 90 Tage ab der Bewertung |

Eine Meldung, die mehr Zeit braucht, erhält eine Erklärung und ein neues Datum.

## Koordinierte Offenlegung

Einzelheiten werden mit der Lösung veröffentlicht, normalerweise innerhalb von 90 Tagen nach der ersten Bewertung. Ein Melder, der eine frühere oder spätere Veröffentlichung wünscht, nennt ein Datum, und beide Seiten einigen sich auf eines. Eine bereits in freier Wildbahn ausgenutzte Schwachstelle wird als Vorfall behandelt ([Reaktion auf Sicherheitsvorfälle](/de/docs/security-incident-response)).

## Namensnennung

Eine bestätigte Meldung wird in den Release Notes oder im Hinweis unter dem Namen oder Pseudonym genannt, das der Melder wählt. Rediacc betreibt kein bezahltes Bounty-Programm.

## Verwandte Themen

- [Reaktion auf Sicherheitsvorfälle](/de/docs/security-incident-response)
- [Kontosicherheit und API](/de/docs/account-security)
