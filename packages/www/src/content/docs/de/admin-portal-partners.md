---
title: Partner-Verwaltung
description: Wie Root-Administratoren Partner, Bewerbungen, Deals, Angebote, Zertifikate, Prüfungen und Testlizenzen verwalten.
category: Guides
tags:
  - account
subcategory: account
order: 16.1
language: de
sourceHash: "71e49d883362ae99"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Partner-Verwaltung

Diese Seiten unter **/account/admin** sind nur für Root zugänglich und steuern das Partnerprogramm. Die Partnerseite beschreibt das [Partner-Portal](/de/docs/partner-portal).

## Partner und Bewerbungen

| Seite | Pfad | Zweck |
|---|---|---|
| Partners | `/account/admin/partners` | Liste der aktiven Partner mit Unternehmen, Stufe und Beitrittsdatum. Nach Stufe und Status filtern |
| Partner detail | `/account/admin/partners/:id` | **Update tier**, sperren und reaktivieren, Eintrag im öffentlichen Verzeichnis freigeben, Grenzen für Testlizenzen überschreiben, Compliance-Checkliste, Mitglieder, Zertifikate und Deals |
| Applications | `/account/admin/partner-applications` | Warteschlange der Beitrittsanfragen. **Review** zeigt Details. **Approve** legt die Partnerorganisation an und sendet einen Anmeldelink per E-Mail. **Reject** erfordert eine Begründung, die der Antragsteller sieht |

Die wirksame Stufe fällt auf Registered zurück, wenn bei Silver oder höher zwei gültige Zertifikate fehlen.

Eine höhere Stufe erreicht ein Partner mit seinen bezahlten Bestellungen der letzten 12 Monate und mit gültigen Zertifikaten. Die Liste und die Seite des Partners zeigen, wer eine Stufe erreicht hat und wer unter dem Betrag seiner Stufe liegt. Ein Mensch entscheidet. Eine Stufe über dem Erreichten braucht einen Grund, und eine niedrigere Stufe beginnt erst nach der Frist im Wiederverkäufervertrag. Der Partner bekommt eine E-Mail und behält die Stufe, wenn er den Betrag vor diesem Tag wieder erreicht.

## Deals und Angebote

| Seite | Pfad | Zweck |
|---|---|---|
| Deals | `/account/admin/partner-deals` | Warteschlange registrierter Deals. Eine Domain, die mehrere Partner registriert haben, wird als Konflikt markiert. **Approve** startet das 90-tägige Schutzfenster. **Reject** erfordert eine Begründung. Ein ausgestelltes Angebot zeigt seinen Freischaltstatus mit **Grant manually**, wo nötig. Die Genehmigung wird abgelehnt, solange eine andere Registrierung den Kunden hält. |
| Quotes | `/account/admin/partner-quotes` | Ausgestellte Angebote über alle Partner mit Gültigkeit und Stand. Der Preis für den Kunden und die Marge des Partners werden nie angezeigt. Der Kunde erscheint nur bei einem registrierten Deal. Nach Partner filtern und danach, ob die Lizenz freigeschaltet wurde |
| Quote detail | `/account/admin/partner-quotes/:id` | Was der Partner bestellt und was er an Rediacc zahlt, verknüpfter Deal und Kunde. Ohne registrierten Deal öffnet sich der Name des Kunden erst nach Angabe eines Grundes, der festgehalten wird |

Auf der Angebotsdetailseite hebt **Record payment and grant license** das Abonnement des Kunden auf die angebotene Edition an, sobald die Zahlung eingegangen ist. Die Freischaltung lässt sich nicht rückgängig machen, und eine aktive Testlizenz wird abgelöst.

## Enthaltene Leistungen

Die Angebotsseite unter `/account/admin/partner-quotes/:id` listet die enthaltenen Leistungen des Angebots auf. Rediacc erbringt sie oder einigt sich mit einem zertifizierten Partner auf eine feste Vergütung:

1. Die Anfrage eines Partners beantworten oder einen Partner auswählen und **Diesen Partner fragen** wählen. Die andere Seite muss zustimmen.
2. Wenn der Kunde die Leistung in Textform bestätigt hat, **Kunde hat bestätigt** wählen und den Tag und den Ort der Bestätigung eintragen.
3. Wenn die Rechnung des Partners bei der Bank bezahlt ist, **Rechnung bezahlt** wählen und den Tag und die Bankreferenz eintragen. Das Portal überweist kein Geld.

**Zurücknehmen** beendet die Vereinbarung, wenn ein Partner nicht leistet. Rediacc erbringt die Leistung dann selbst oder fragt einen anderen Partner. Anfragen, offene Rechnungen und verspätete Leistungen stehen oben auf `/account/admin/partner-quotes`.

## Zertifizierung

| Seite | Pfad | Zweck |
|---|---|---|
| Question bank | `/account/admin/question-bank` | Prüfungsfragen nach Track, Thema und Schwierigkeit anlegen und bearbeiten, mit Optionen, richtiger Antwort und Erklärung. **Deactivate** nimmt eine Frage aus neuen Prüfungen und lässt frühere Versuche auswertbar |
| Certificates | `/account/admin/certificates` | Zertifizierungen über alle Partner, nach Partner filterbar. **Revoke** entzieht ein Zertifikat sofort |
| Catalog versions | `/account/admin/catalog-versions` | Veröffentlichte Katalogstände des Angebotsgenerators. **View** zeigt eine Version. Eine neue veröffentlichen Sie, indem Sie ihr JSON einfügen, das vor dem Speichern validiert wird |

## Aufsicht über Testlizenzen

Die Seite unter **/account/admin/evals** listet von Partnern ausgestellte Testlizenzen mit Partner, Kunde, Tarif sowie Ausstellungs- und Ablaufdatum. Filtern Sie nach Status und nach Lizenzen, die innerhalb von sieben Tagen ablaufen. **Revoke** beendet eine Testlizenz, setzt das Abonnement des Kunden aus und gibt einen der Testlizenz-Plätze des Partners frei.

## Betrieb des Partnerprogramms

Die Seite unter **/account/admin/partner-program** führt das Empfehlungsprogramm und die Rolle der Handelsvertreter. Sie hat Tabs für die heutigen Fälle, Partner, Handelsvertreter, Geld, Einstellungen, Schalter und Vereinbarungen. Jeder Teil ist aus, bis der Betreiber ihn einschaltet, und ein Tab sagt, welchen Schalter er braucht.

## Liste für heute

Der Tab **Today** listet die Fälle, die auf eine Person warten. Jede Entscheidung braucht eine Begründung, die der Partner bei einem Nein lesen kann. Einem abgelehnten Bewerber kann ein neuer Antrag erlaubt werden.

| Fall | Entscheidung |
|---|---|
| Möchte beitreten | Ein Unternehmen annehmen oder ablehnen |
| Erste Zahlung | Ein Blick auf jeden Partner vor der ersten Auszahlung |
| Agentenkandidat | Zum Interview einladen oder ablehnen |
| Jährliche Agentenangaben | Angaben annehmen oder als nicht angenommen vermerken |
| Partner sperren | Sperren oder aktiv lassen |
| Zurückgehaltene Auszahlung | Freigeben oder weiter zurückhalten |
| Frage zu einer Abrechnung | Der Partner hat recht, oder die Abrechnung stimmt. Der Betrag auf der Abrechnung wird in beiden Fällen pünktlich gezahlt |
| Widerspruch gegen eine Rechnung | Festhalten, wer recht hatte. Das Dokument ist keine Rechnung mehr, der Partner schickt eine eigene, und der Betrag wird trotzdem gezahlt |
| Umsatzsteuer unklar oder EU-Kleinunternehmernummer | Die fehlende Angabe klären oder die Nummer prüfen |
| Saldo unter null | Den Partner um das Geld bitten oder es von späteren Vergütungen abziehen |
| Prämie für eine Empfehlung | Gewähren oder nicht, wenn sich beide Konten von derselben Internetadresse registriert haben |
| Agent meldet einen Kunden | Den Kunden für den Agenten zählen oder nicht. Hat ein anderer Partner den Kunden, zuerst beide fragen und den Anteil wählen |
| Eine Pause endet bald | Die Pause beenden oder vorerst weiterlaufen lassen |
| Interessenkonflikt | Mit dem Partner sprechen, dann die Vergütung zulassen oder das Geld zurückhalten |
| Lebt überwiegend von Rediacc | Festhalten, ob die Vereinbarung noch passt. Der Partner verliert keine Vergütung |
| Zahlung oder Erstattung beim Kunden eines Partners | Festhalten, ob etwas nicht stimmt. Sonst geschieht nichts von selbst |
| Pflicht eines Landes | Als erledigt oder nicht gelöst festhalten. Keine Zahlung wartet darauf |
| Umzug oder geänderte Tatsachen | Neue Länder und Antworten übernehmen oder die alten lassen. Nichts endet von selbst |
| Wem gehört das Bankkonto? | Zahlungen auf das Konto erlauben oder um ein anderes bitten. Vor der Entscheidung geht kein Geld dorthin |

## Programmpartner und Agenten

Der Tab **Partners** listet Partner mit Rolle, Status, Vertragsfassung, Empfehlungen und noch offenen Vergütungen und zeigt das Limit aktiver Partner. Eine Zeile bietet **Suspend**, **End the suspension**, **End the agreement** und **A customer forgot the code**. Der Link eines gesperrten Partners zählt keine neuen Kunden, und bereits verdientes Geld wird weiterhin gezahlt. Beim Aufheben einer Sperre lassen sich die Registrierungen aus der Pause gutschreiben. Eine Vereinbarung endet nach der Kündigungsfrist, auch bei einer per Brief oder E-Mail eingegangenen Kündigung, oder aus wichtigem Grund sofort. Ein vergessener Code wird ab dem Tag der Registrierung gutgeschrieben, daher vorher beim Kunden nachfragen, wer ihn geworben hat. Eine Sperre hat eine Höchstdauer, und ein Fall im Tab **Today** fragt nach, bevor sie abläuft.

Der Tab **Agents** zeigt Bewerbungen und Antworten. Eine Karte zeigt, was geprüft wurde: Ab 10 Arbeitnehmern und ohne offenen Punkt fehlt nur ein Klick, bei 3 bis 9 stehen die offenen Punkte zuerst. Immer entscheidet ein Mensch. **Invite** verschickt die Einladung nur, wenn die Rücklage abdeckt, was bei Vertragsende fällig werden kann.

## Geld und Rücklage

Der Tab **Money** vermerkt Zahlungen und sendet keine. Zuerst wird bei der Bank überwiesen, dann hält **Mark as paid** Datum und Bankreferenz fest. Das Bankkonto lässt sich dort anzeigen, und jeder Blick wird protokolliert. Ein geändertes Konto wird mit dem Partner über eine zuvor bekannte Telefonnummer oder Adresse geprüft. **Recorded by mistake** nimmt einen Vermerk nur zurück, wenn das Geld die Bank nicht verlassen hat, und nicht mehr, sobald eine spätere Abrechnung raus ist. **Correct an amount** und **Count a customer of another region for a partner** setzen eine Zeile auf die nächste Abrechnung des Partners. Der Tab listet auch bezahlte Rechnungen, denen noch eine Angabe für die Vergütung fehlt, und die Prämien für das Einladen von Freunden, die sich zurücknehmen lassen. Die Rücklage für Agenten zeigt Bestand, Bedarf und freien Betrag, und ein Eintrag wird erfasst, nachdem das Geld bewegt wurde. Mit der ID eines Kunden zeigt der Tab auch dessen Empfehlungslink. Er lässt sich nach einem Verstoß gegen die Bedingungen abschalten und wieder einschalten. Ein entschiedener Fall lässt sich als strittig markieren und bleibt dann erhalten, bis die Markierung entfernt ist.

Der Eurobetrag ist der auf der Abrechnung, zu ihrem Kurs der Europäischen Zentralbank. Der Kurs wird täglich gelesen, und ein fehlender lässt sich von Hand eintragen. **Hold** hält eine Auszahlung zurück, und der Partner liest den Grund. Der Tab zeigt auch Geld, um dessen Rückzahlung Partner gebeten wurden, und die Vergütungen an Partner im Ausland für die Umsatzsteuererklärung. Eine Erstattung an einen Kunden wird auf der [Rechnungsseite](/de/docs/admin-portal#invoices) erfasst, und die Vergütung folgt von selbst.

Auszahlungen gehen nur auf ein Konto auf den eigenen Namen des Partners oder den seiner Firma. Ist der Inhaber keiner der Namen, die wir kennen, warten die Auszahlungen, bis Sie den Fall **Wem gehört das Bankkonto?** auf dem Reiter **Heute** entscheiden. Ein früheres Konto, auf das schon gezahlt wurde, lässt sich weiter verwenden. Dasselbe Konto bei zwei Partnern eröffnet ebenfalls einen Fall, und keiner der beiden erfährt vom anderen. Die erste Zahlung auf ein neues Konto wartet bis zu sieben Tage, längstens bis zu dem Tag, an dem sie fällig ist, aber immer mindestens zwei Tage ab der Änderung, und braucht einen Anruf beim Partner, der auf dem Reiter notiert wird. Bis dahin wird das neue Konto nicht angezeigt.

## Programmeinstellungen

Der Tab **Settings** lädt zuerst Version 1 aus den schriftlichen Bedingungen. Die Länder, deren Regeln gelesen sind, sind darin geöffnet, jedes mit seinen Bedingungen. Jede spätere Änderung ist eine neue Version, die sofort oder an einem späteren Datum beginnt, und die Historie bewahrt die älteren. Bereits verdiente Beträge ändern sich nicht. Ein Land wird geöffnet, nachdem seine Regeln im amtlichen Text gelesen wurden, mit Datum, Leser, Link und dem Kreis der Berechtigten. Ein Partner behält die Einstellungen der Vertragsfassung, die er unterschrieben hat. Neue Beträge oder Fristen erreichen Partner nur über eine neue Vereinbarung, und der Tab **Agreements** warnt, solange Einstellungen und veröffentlichter Text voneinander abweichen.

## Schalter

Vor dem Einschalten steht da, was erfüllt sein muss. Das Ausschalten wirkt sofort und löscht nichts. Hier lässt sich auch die Rangliste pausieren. Ein Verlauf im selben Tab zeigt, wer welchen Teil ein- oder ausgeschaltet hat. Solange die Rangliste eingeschaltet ist, listet der Tab auch die Namen, deren Anzeige Partner zugestimmt haben. **Take back** entfernt einen Namen sofort, etwa einen, der zu einem anderen Unternehmen gehört. Der Partner liest den Grund, erscheint als „Partner“ und kann einen anderen Namen wählen.

| Schalter | Was er öffnet |
|---|---|
| Joining | Anträge als Empfehlungspartner |
| Signing | Unterschriften unter Vereinbarungen |
| Sales agents | Bewerbungen, Einladungen und Verträge für Agenten |
| Reseller agreement | Den Vertrag, den Wiederverkäufer im Portal lesen und unterschreiben |
| Calculators | Den Vergütungsrechner |
| Recording earnings | Vergütungen, die bei Kundenzahlungen erfasst werden |
| Payouts | Abrechnungen und Auszahlungen |
| Invite a friend | Weiterempfehlen für Kunden |
| Interviews | Agenten-Interviews |
| Leaderboard | Den Partnervergleich |
| Partner chat | Den KI-Chat für Partner |

## Vereinbarungen

Der Tab **Agreements** legt einen Text als Entwurf an und veröffentlicht ihn, nachdem er gelesen wurde. Ein veröffentlichter Text ändert sich nie, und eine neue Version kann eine erneute Unterschrift verlangen. Empfehlungsvereinbarungen werden für Rediacc automatisch unterschrieben. Agentenverträge werden nach dem Agenten von Hand unterschrieben. Unterschriebene Dateien lassen sich herunterladen, und eine Kopie aus einem externen Signaturdienst kann abgelegt werden. Ein Entwurf übernimmt die Beträge und Fristen einer Einstellungsversion in seinen Anhang. Jede Version hat einen englischen und einen deutschen Text mit denselben nummerierten Abschnitten, und das unterschriebene PDF enthält beide. Maßgeblich ist der englische Text, und ein Partner darf sich auf den deutschen berufen, wo dieser für ihn günstiger ist.

## Agenten-Interviews

Die Seite unter **/account/admin/partner-program/interviews** listet Interviews mit Kandidat, Datum, Gespräch oder schriftlich und Stand. Die Detailansicht zeigt die Antworten unter jeder Frage mit Zitaten, die unbeantworteten Fragen und das ganze Gespräch. Eine KI ordnet nur die Worte und vergibt keine Punkte. Eine Person nimmt an oder lehnt ab, mit einer Begründung, die der Kandidat sieht.

## Verwandte Themen

- [Admin-Portal](/de/docs/admin-portal)
- [Partner-Portal](/de/docs/partner-portal)
