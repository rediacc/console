---
title: Partner-Kunden, Deals und Angebote
description: Wie Partner Kunden und Testlizenzen verwalten, Deals registrieren und Kundenangebote erstellen.
category: Guides
tags:
  - account
subcategory: account
order: 15.1
language: de
sourceHash: "8923f161751aa8d1"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

# Partner-Kunden, Deals und Angebote

Diese Seiten unter **/account/partner** decken die kommerzielle Arbeit eines Partners ab: Kunden, Testlizenzen, registrierte Deals und Angebote.

## Kunden

Die Seite unter **/account/partner/customers** listet die Organisationen, die der Partner betreut, durchsuchbar nach Unternehmen oder Kontakt. Eine eingetippte Adresse legt kein Konto an und verschickt keine E-Mail. Der Kunde verbindet sich, indem er einen Link annimmt:

1. **Kunde hinzufügen** wählen und Unternehmen, Kontaktname und optional eine Kontakt-E-Mail eingeben. Die E-Mail ist nur eine Notiz.
2. Den vom Portal angezeigten Link kopieren und an den Kunden senden. Er gilt einmal, bis zum angezeigten Datum.
3. Der Kunde öffnet den Link, meldet sich mit seinem eigenen Konto an und nimmt an. Annehmen kann nur der Inhaber seiner Organisation.

Danach erscheint der Kunde als angenommen statt wartend. Solange er wartet, macht **Neuen Link erstellen** ältere Links ungültig, und die Kontakt-E-Mail lässt sich notieren oder korrigieren. Ein Kunde gehört nur zu einem Partner.

### Eine falsche Annahme zurücknehmen

Hat das falsche Konto angenommen, öffnet ein Partner-Admin die Kundenseite und wählt **Falsches Konto?**. Der Kunde wartet dann wieder, alte Links gelten nicht mehr und ein neuer Link kann gesendet werden. Das Portal lehnt ab, solange der Kunde eine aktive Testlizenz (zuerst widerrufen), ein ausgestelltes Angebot (zuerst archivieren) oder eine laufende bezahlte Lizenz (Support kontaktieren) hat. Auch einen Kunden, der vor Einführung der Kundenlinks verbunden wurde, übernimmt der Support.

## Testlizenzen

Die Kundenseite unter **/account/partner/customers/:id** zeigt Kontaktdaten und Testlizenzen. Die folgenden Aktionen setzen einen Kunden voraus, der angenommen hat.

- **Login-Link senden** schickt dem Kunden einen Anmeldelink per E-Mail.
- **Testlizenz ausstellen** ist für einen Kunden gedacht, der Enterprise ernsthaft in Betracht zieht. Die Testlizenz läuft eine gewählte Anzahl von Tagen bis zu einem Höchstwert. Pro Kunde gibt es eine; eine versehentlich ausgestellte lässt sich innerhalb von 24 Stunden widerrufen und neu ausstellen. Wie viele gleichzeitig laufen dürfen, ist für den Partner begrenzt.
- Jede Lizenz kann heruntergeladen, erneut gesendet oder widerrufen werden. Ein Widerruf beendet den Zugriff des Kunden.

Kunden sehen ihre Testlizenz im Tab Test licenses, der unter [Abonnement & Lizenzierung](/de/docs/subscription-licensing) beschrieben ist.

## Deals

Die Registrierung eines Deals schützt die Marge des Partners bei einer Opportunity für 90 Tage, sobald der Deal genehmigt ist. In diesem Zeitraum kann nur eine genehmigte Registrierung einen Kunden halten, erkannt an der Unternehmensdomain. Eine zweite Registrierung lässt sich trotzdem einreichen. Das Portal weist dann auf die genehmigte hin, und die zweite kann nicht genehmigt werden, solange die erste gilt.

1. Öffnen Sie **/account/partner/deals/new**.
2. Wählen Sie einen vorhandenen Kunden oder geben Sie einen neuen ein (Unternehmen und Domain).
3. Geben Sie Wert und Währung, ein erwartetes Abschlussdatum, das weit genug in der Zukunft liegt, und eine Beschreibung ein. Verlängerungen lassen sich nicht als neue Deals registrieren.
4. Reichen Sie ihn zur Genehmigung ein.

Die Liste unter **/account/partner/deals** zeigt Nummer, Kunde, Wert, Status und Schutzfenster, filterbar nach Status. Eine Deal-Seite unter **/account/partner/deals/:id** zeigt die Beschreibung, die Status-Zeitleiste, das Schutzfenster und verknüpfte Angebote. Solange der Deal genehmigt ist und im Fenster liegt, gilt der Rabatt für registrierte Deals auf verknüpfte Angebote. **Als gewonnen markieren** und **Als verloren markieren** funktionieren nur, solange das Fenster offen ist.

## Angebote

Die Seite unter **/account/partner/offers** listet Kundenvorschläge mit Preisangebotsnummer, Status und letzter Aktualisierung auf. **Neues Angebot** nimmt einen Namen und einen Kunden. Eine Zeile lässt sich öffnen, duplizieren, nach der Ausstellung archivieren oder als Entwurf löschen.

Der Builder unter **/account/partner/offers/:id** hat die Abschnitte **Einrichtung**, **Kapazität** und **Funktionsanpassungen**, je einen für jede Dienstleistung (Schulung, Support, Migration, Wiederherstellung und Sicherheit), **Enthaltene Leistungen** und **Rabatt**, und `/account/partner/offers/:id/:section` öffnet einen davon. Änderungen werden automatisch gespeichert, und ein registrierter Deal wird im Abschnitt **Rabatt** verknüpft. **Preisangebot ausstellen** friert einen Snapshot ein, vergibt eine Preisangebotsnummer und macht das Angebot schreibgeschützt.

Der Vorschlag unter **/account/partner/offers/:id/proposal** ist die Ansicht für den Kunden. **PDF herunterladen** erzeugt das Dokument zum Versand.

## Enthaltene Leistungen

Ein großes Geschäft bringt weitere Leistungen ohne Berechnung mit: ein Sicherheitspaket, mehr Plätze in der öffentlichen Gruppenschulung und bei den größten Geschäften Support rund um die Uhr. Der Abschnitt **Enthaltene Leistungen** im Builder zeigt, welche davon das Geschäft hat und was bis zur nächsten fehlt. Leistungen des Rediacc-Teams beginnen an dem Tag, den der unterschriebene Vertrag nennt.

- Sie kommen von selbst dazu. Der Vorschlag nennt jede mit ihrem Listenwert und sagt, wer sie erbringt.
- Die Schwelle richtet sich nach dem Listenwert des Geschäfts über die gesamte Laufzeit. Ein eigener Rabatt des Partners ändert daran nichts.
- Rediacc bezahlt und erbringt sie. Der Partner zahlt dafür nichts und verdient daran nichts.
- Ein größeres Paket, das ein enthaltenes umfasst, kostet nur den Unterschied. Der Partner kauft diesen Unterschied zu seinem üblichen Einkaufspreis.

Ein Partner mit einem gültigen Zertifikat kann ein Sicherheitspaket oder Schulungsplätze für Rediacc erbringen, gegen eine feste Vergütung:

1. Das Preisangebot ausstellen, den Abschnitt **Enthaltene Leistungen** öffnen und **Anfragen, sie zu erbringen** wählen. Beide Seiten vereinbaren das für jede Bestellung. Auch Rediacc kann einen Partner fragen. Diese Anfrage erscheint auf der Seite **Angebote**.
2. Sobald beide Seiten zugestimmt haben, nennt der Vorschlag den Partner im Auftrag von Rediacc. Der Partner erbringt die Leistung innerhalb von 90 Tagen nach der Bestellung.
3. Wenn der Kunde die Leistung bestätigt hat, sendet der Partner seine Rechnung und trägt die Nummer auf der Seite **Angebote** ein. Rediacc zahlt innerhalb von 30 Tagen.

## Verwandte Themen

- [Partner-Portal](/de/docs/partner-portal)
- [Partner-Verwaltung](/de/docs/admin-portal-partners)
