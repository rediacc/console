---
title: Partner-Portal
description: Die Seiten für Reseller-Partner, das Empfehlungsprogramm, der Bereich für Handelsvertreter, Einnahmen und Rangliste.
category: Guides
tags:
  - account
subcategory: account
order: 15
language: de
sourceHash: "4b54a5a125460a9c"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Partner-Portal

Das Partner-Portal ist der Teil des Webportals für Mitglieder des Rediacc-Partnerprogramms, unter **/account/partner**. Es deckt den Beitritt zum Programm, die Zertifizierung, die Verwaltung von Kunden und Testlizenzen sowie die Registrierung von Deals und das Erstellen von Angeboten ab. Wer sowohl zum Programm als auch zu einem regulären Konto gehört, wählt bei der Anmeldung eines aus und kann in der Seitenleiste wechseln. Ein Konto außerhalb des Programms sieht einen Hinweis, dass Partnerzugang nötig ist. Kunden, Deals und Angebote beschreibt [Partner-Kunden, Deals und Angebote](/de/docs/partner-portal-customers).

Das Empfehlungsprogramm und die Rolle als Handelsvertreter haben eigene Seiten unter **/account/partner-program**, beschrieben ab [Dem Empfehlungsprogramm beitreten](#join-the-referral-program). Diese Seiten erscheinen, wenn das Programm geöffnet ist.

## Dem Programm beitreten

1. Öffnen Sie den Link in der Einladungs-E-Mail. Er führt zu **/account/partner/invite/accept**.
2. Der Link tritt der Partnerorganisation bei und führt weiter zum Portal.

Ein Link ohne Token, ein abgelaufener oder ein bereits verwendeter zeigt eine Erklärung. Ein Partner-Administrator kann eine neue Einladung senden. Diese Einladung gehört zum Reseller-Programm. Dem Empfehlungsprogramm tritt man direkt im Portal bei.

## Dashboard, Team und Profil

| Seite | Pfad | Zweck |
|---|---|---|
| Dashboard | `/account/partner` | Stufenfortschritt mit den Anforderungen der nächsten Stufe, eine Warnung, wenn Zertifikate innerhalb von 30 Tagen ablaufen, jüngste Deals, Erfolge und die Drill-Serie |
| Team | `/account/partner/team` | Mitglieder und ausstehende Einladungen. Partner-Admins können per geschäftlicher E-Mail **Mitglied einladen**, ein Mitglied **Entfernen** und eine Einladung **Abbrechen**. Andere Mitglieder sehen nur die Liste |
| Public profile | `/account/partner/profile` | Der Eintrag im öffentlichen Verzeichnis Find a partner. Der Eintrag ist freiwillig. Felder sind Anzeigename, Beschreibung, Logo-URL, Länder, Sprachen und Leistungen. **Eintrag speichern** speichert sie |
| Agreement | `/account/partner/agreement` | Der Wiederverkäufervertrag auf Englisch und Deutsch zum Lesen, Unterschreiben und Herunterladen. Die Seite erscheint, sobald Rediacc sie geöffnet hat. Unterschreiben kann nur der Inhaber oder ein Administrator der Organisation, und ohne Unterschrift endet nichts |

Ein Administrator genehmigt jeden Eintrag, und die Änderung eines öffentlichen Feldes schickt ihn zur Genehmigung zurück. Nur ein Partner-Admin kann bearbeiten.

## Zertifiziert werden

1. Öffnen Sie **/account/partner/study**. Drei Tracks (Vertrieb, Technik und Clustering) sind Abfolgen von Modulen.
2. Öffnen Sie ein Modul. Seine Lektion enthält interaktive Aktivitäten, und **Als abgeschlossen markieren** wird freigeschaltet, nachdem jede Aktivität ausprobiert wurde.
3. Sind die Module eines Tracks abgeschlossen, wird **Prüfung ablegen** der nächste Schritt.
4. Öffnen Sie **/account/partner/exam/:track** und wählen Sie **Prüfung starten**. Die Prüfung hat 20 Fragen in 30 Minuten. **Prüfung abschicken** wertet sie aus.
5. Ab einer Punktzahl von 10 gilt sie als bestanden und stellt ein Standardzertifikat aus. Ab 17 Punkten wird das Pro-Zertifikat ausgestellt. Nach einem Fehlschlag empfiehlt die Ergebnisansicht Module zur Wiederholung.

Der tägliche Drill unter **/account/partner/drill** besteht aus fünf Fragen pro Tag ohne Timer. Eine falsche Antwort kostet nichts, jede Antwort zeigt eine Erklärung, und die Zusammenfassung zeigt die aktuelle und die längste Serie.

## Zertifikate

Die Seite unter **/account/partner/certificates** listet Zertifikate mit Nummer, Inhaber, Track, Daten und Status. **PDF herunterladen** speichert eines, und **Verifizierungslink kopieren** liefert einen Link, den jeder öffnen kann. Verlängerungsdaten steuern die Warnungen im Dashboard.

Die öffentliche Seite unter **/account/verify** prüft eine Zertifikatsnummer, und **/account/verify/:certificateNumber** öffnet das Ergebnis direkt. Eine Anmeldung ist nicht nötig. Sie zeigt Inhaber, Track, Programm, Status und Daten oder gibt an, dass die Nummer nicht gefunden wurde.

## Vertriebsunterstützung

Der Index unter **/account/partner/enablement** sammelt Gesprächspunkte und Leitfäden: was Rediacc ist, ein Elevator Pitch, Kernfähigkeiten, ein Leitfaden für das Erstgespräch, der Umgang mit Einwänden, die Wettbewerbspositionierung, ein Lösungsauswähler, Produkt versus Services und eine Erläuterung der Preise. Jedes Thema öffnet sich unter **/account/partner/enablement/:slug**.

## Dem Empfehlungsprogramm beitreten

Ist das Programm geöffnet, kann eine Organisation unter **/account/partner-program/join** Empfehlungspartner werden. Bewerben können sich nur Inhaber oder Admins der Organisation. Die Seite führt durch fünf Schritte:

1. **Land**: wo das Unternehmen registriert ist und von welchem Land aus die Tätigkeit als Partner überwiegend ausgeübt wird, dazu die Art des Unternehmens, selbstständig oder Firma. Beide Länder müssen geöffnet sein. Die Seite sagt, wenn eines es nicht ist, und dann wird nichts gespeichert. Manche Länder verlangen eine Bestätigung oder eine Registernummer. Die Seite zeigt, was dort gilt, und die Antworten werden Teil des Vertrags.
2. **Unternehmen**: Name, Website und eine Umsatzsteuer- oder Registernummer.
3. `Was Sie verdienen`: Vergütungstabelle, Bonus, Obergrenze und die Regeln auf einer Seite, mit den gültigen Beträgen.
4. **Regeln**: fünf kurze Fragen, die beliebig oft wiederholt werden können.
5. **Vereinbarung**: Name, Position und die Bestätigung der Zeichnungsberechtigung. Das Portal kann vorher eine Identitätsprüfung verlangen.

Die Vereinbarung hat einen englischen und einen deutschen Text, und ein Umschalter zeigt den einen oder den anderen. Beide werden zusammen unterschrieben und stehen in einem PDF. Maßgeblich ist der englische Text. Wo der deutsche Text für den Partner günstiger ist, darf er sich darauf berufen. Neben der Unterschrift steht eine Frage, die nicht zur Vereinbarung gehört: ob die [Rangliste](#leaderboard-and-leaving-it) einen Namen zeigen darf. Nichts ist vorausgewählt, und unterschreiben lässt sich mit Ja und mit Nein.

Ein Antrag kann warten, etwa auf die Prüfung durch eine Person, auf einen freien Partnerplatz oder auf die Prüfung der Umsatzsteuernummer. Die Seite nennt den Grund und den nächsten Schritt. Bei einer Ablehnung steht dort, was die prüfende Person geschrieben hat und wann ein neuer Antrag möglich ist. Nach der Unterschrift zeigt eine Willkommensseite den persönlichen Link und Code und bietet die unterschriebene Vereinbarung an. Wer als Partner eine beendete Vereinbarung hatte, kann über die Startseite erneut beitreten. Die Prüfungen laufen noch einmal, und wenn Rediacc die frühere Vereinbarung beendet hat oder die Vorgeschichte einen Blick verlangt, entscheidet zuerst eine Person.

## Partnerseite und Link

Die Seite unter **/account/partner-program** ist die Startseite eines Empfehlungspartners. Sie zeigt den persönlichen Link und Code mit Kopierknöpfen und eine fertige Nachricht, die offen sagt, dass der Absender vergütet wird. Ein Partner sagt das überall, wo er Link oder Code teilt, und verschickt keine Kaltakquise-E-Mails und führt keine Kaltanrufe. Nur Inhaber und Admins der Organisation sehen diese Seite. Vergütung, Kündigungsfrist und Auszahlungsregeln stammen aus der unterschriebenen Fassung der Vereinbarung, neue Beträge gelten für einen Partner also erst nach einer neuen Unterschrift. Ein Hinweisbanner bittet um diese Unterschrift, und unterschriebene Exemplare lassen sich hier herunterladen.

Ein Unternehmen zählt, wenn es sich über den Link registriert oder den Code auf seiner Abonnementseite eingibt. Der Code wird innerhalb der dort genannten Frist angenommen, gerechnet ab der ersten Registrierung dieses Unternehmens und nur vor seiner ersten Zahlung. Ein Unternehmen zählt als ein Kunde, auch mit mehreren Konten, etwa bei gleichem Inhaber, gleicher geschäftlicher E-Mail-Domain oder gleicher Umsatzsteuer-ID. Stellen zwei Partner dasselbe Unternehmen vor, zählt die frühere Empfehlung. Der Kunde sieht einen Hinweis, der den Partner nennt. Die Liste der Empfehlungen zeigt Status und bisherige Vergütung, ohne private Angaben zum Kunden.

| Status | Bedeutung |
|---|---|
| Registriert | Der Kunde hat ein Konto. Noch ist nichts verdient |
| Gekauft | Eine Bestellung liegt vor. Die Vergütung folgt der Zahlung |
| Zahlt | Der Kunde zahlt in Raten, und die Vergütung wächst mit jeder Zahlung |
| Bezahlt | Der Kunde hat bezahlt |
| Nicht gezählt | Keine Vergütung. Die Zeile nennt den Grund, etwa dass ein anderer Partner zuerst da war |

Ein pausiertes oder beendetes Partnerkonto behält seine Liste, und die Seite erklärt, was das für den Link bedeutet.

Manche Empfehlungen können keine Vergütung bringen, weil der Partner auch dem Kunden verpflichtet ist. Vor der ersten Zahlung stellt die Seite deshalb einige Fragen, etwa ob der Partner beim Kunden über den Kauf entscheidet oder ihn gegen Bezahlung berät. Ein Ja ist kein Vorwurf. Eine Person sieht es sich an und spricht mit dem Partner. Ändert sich etwas, lassen sich die Fragen erneut beantworten. Einmal im Jahr fragt die Seite außerdem, ob der größte Teil der Geschäftseinnahmen von Rediacc kommt. Wegen dieser Antwort geht keine Vergütung verloren.

## Einnahmen und Abrechnungen

Die Seite unter **/account/partner-program/earnings** zeigt, was verdient ist, was auf die nächste Abrechnung kommt, was übertragen und was ausgezahlt ist, samt Datum der nächsten Abrechnung. Pro Monat gibt es eine Abrechnung, und das Geld kommt spätestens am letzten Tag des Folgemonats. Jede Abrechnung lässt sich ansehen oder als PDF herunterladen, und eine Korrektur steht mit ihrem Grund darin.

Vergütungen werden in US-Dollar berechnet und in Euro ausgezahlt. Die Abrechnung nutzt den letzten Kurs der Europäischen Zentralbank vor ihrem Tag. Danach ändert sich der Eurobetrag nicht mehr.

Bei Empfehlungspartnern wird ein Betrag unter der auf der Seite genannten Mindestauszahlung übertragen und geht nicht verloren. Er wird mindestens einmal im Jahr mit der Abrechnung für Dezember ausgezahlt, oder mit der nächsten Abrechnung, wenn der Partner auf der Seite darum bittet. Verkaufsagenten haben keinen Mindestbetrag.

Bekommt ein Kunde Geld zurück, kann die Vergütung eines Empfehlungspartners sinken. Für einen Kunden beträgt sie nie mehr als einen festen Anteil des Geldes, das Rediacc behält. Die Vereinbarung nennt diesen Anteil, und eine kleine Erstattung ändert oft nichts. Die Abrechnung zeigt, was eingegangen, erstattet und behalten wurde und wie hoch die Vergütung dann höchstens sein kann. Die Provision eines Verkaufsagenten sinkt nur, wenn der Grund der Erstattung nicht bei Rediacc lag.

Jede Abrechnung ist zugleich die Rechnung, außer der Partner wählt **Ich möchte eigene Rechnungen schicken**. Ab der nächsten Abrechnung sendet der Partner dann eine Rechnung als PDF an contact@rediacc.com und trägt ihre Nummer auf der Abrechnungsseite ein. Die Zahlung wartet auf diese Nummer.

**Etwas stimmt nicht** auf einer Abrechnung schickt eine kurze Nachricht an eine Person, bis zu dem dort genannten Datum, auch nach der Zahlung. Die Auszahlung des Betrags auf der Abrechnung hält das nicht auf. Nur der angesprochene Teil wartet auf die Antwort.

**Der Rechnung widersprechen** ist etwas anderes und bei einem falschen Betrag nicht nötig. Das Gesetz erlaubt es, der Abrechnung als Rechnung zu widersprechen. Das Dokument ist dann sofort keine Rechnung mehr, und auf der Seite lässt sich das nicht zurücknehmen. Der Betrag wird trotzdem gezahlt. Der Partner schreibt eine eigene Rechnung und trägt ihre Nummer auf der Abrechnungsseite ein.

## Steuer- und Auszahlungsdaten

Eine Karte auf der Einnahmenseite enthält den rechtlichen Namen, Anschrift und Land, Umsatzsteuer-ID oder Steuernummer, ob Umsatzsteuer berechnet wird, Kontoinhaber, IBAN und optional BIC. Für eine Auszahlung müssen diese Angaben vollständig sein. Beim Speichern wird die Identität geprüft. Danach sind nur die letzten vier Zeichen von Steuernummer und IBAN sichtbar, und ein leeres Feld behält den gespeicherten Wert. Jede Änderung des Bankkontos oder des Kontoinhabers löst außerdem eine E-Mail an Inhaber und Admins der Organisation aus.

Das Bankkonto muss auf den eigenen Namen des Partners oder den seiner Firma lauten. Ein Konto auf einen anderen Namen sieht sich zuerst ein Mensch bei Rediacc an, und der Partner bekommt eine E-Mail. Das Geld bleibt das des Partners. Die erste Zahlung auf ein neues Konto wartet mindestens zwei und höchstens sieben Tage, und Rediacc ruft den Partner vorher an. Das schützt das Geld des Partners.

## Rechner

Die Seite unter **/account/partner-program/calculator** zeigt, was eine Bestellung einbringt. Eingegeben werden Tarif, Anzahl der Lizenzen, monatliche oder jährliche Zahlung und optional ein Rabatt. Das Ergebnis nennt den Preis des ersten Jahres, die Vergütung und den höchsten Betrag, den die Bestellung einbringen kann. Empfehlungspartner sehen zusätzlich die Bonusstufen. Wer beide Rollen hat, wählt die anzuzeigende. Reseller kalkulieren ihre Angebote im Angebotsbaukasten. Wer unterschrieben hat, sieht die Beträge der unterschriebenen Fassung. Eine große Bestellung eines vorgestellten Kunden verkauft Rediacc direkt und vergütet sie mit dem höchsten Betrag, außer ein Reseller hat den Kunden vorher registriert.

## Handelsvertreter

Handelsvertreter wird man auf Einladung. Die Seite unter **/account/partner-program/agent** zeigt den jeweiligen Schritt:

1. **Bewerben** mit der Zahl der Arbeitnehmer und wo sie zu sehen ist, dem Zugangsweg (Empfehlungspartner mit zahlenden Kunden oder etabliertes Unternehmen), den beiden Ländern mit ihren Fragen, den Angaben zum Unternehmen, einigen Fragen zur Erfahrung und Referenzen. Handelsvertreter sind Unternehmen mit mindestens 3 Arbeitnehmern. Ein kleineres Unternehmen sieht den Weg zum Empfehlungsprogramm, und nichts wird gespeichert. Jede Bewerbung wird von einer Person gelesen.
2. Das [Interview](#agent-interview) führen.
3. Die Einladung vor dem genannten Datum annehmen, indem der Vertrag gelesen und unterschrieben wird. Danach unterschreibt Rediacc, und das PDF steht zum Download bereit. Die beiden Sprachen und die Frage nach dem Namen funktionieren wie im [Empfehlungsprogramm](#join-the-referral-program).

Ein aktiver Agent findet eine Karte mit persönlichem Link und Code, Einnahmen, Links zu Abrechnungen und Rechner, seine Kunden, das Material, das vor Kundengesprächen zu lesen ist, und den Vertrag. Unterschriebene Exemplare lassen sich herunterladen. Einmal im Jahr bestätigt eine kurze Erklärung, dass die Arbeit weiterhin selbstständig ist. Eine neue Vertragsfassung wird zum Lesen und Unterschreiben vorgelegt.

Manchmal kommt ein Kunde durch die Arbeit eines Agenten, aber ohne Link oder Code, oder andere waren beteiligt. Der Agent kann diesen Kunden auf derselben Seite melden, auch nach dem Vertragsende. Gefragt wird nach dem Namen, der E-Mail-Adresse des Kontos, dem Tag des ersten Kontakts und dem, was der Agent getan hat. Der Agent informiert die Kontaktperson beim Kunden, bevor er die Meldung sendet. Eine Person entscheidet und nennt den Grund. Hat ein anderer Partner den Kunden, kann der Agent einen Anteil bekommen.

## Agenten-Interview

Die Seite unter **/account/partner-program/interview** ist für eingeladene Kandidaten, und die Agentenseite verlinkt sie. Eine Willkommensseite erklärt den Ablauf, und vor der ersten Frage steht ein Einwilligungstext. Die Antworten können gesprochen oder geschrieben werden. Beide Wege stellen dieselben Fragen und zählen gleich.

Im Gespräch spricht eine KI mit dem Kandidaten, kein Mensch. Zuerst wird das Mikrofon getestet, und das Gespräch kann jederzeit beendet und schriftlich fortgesetzt werden. Ein schriftlicher Entwurf wird beim Tippen gespeichert, abgeschickte Antworten lassen sich nicht mehr ändern.

Eine Person liest die Antworten und entscheidet. Es gibt keine Punktzahl. Die Antworten werden bis zu dem auf der Seite genannten Datum als Text aufbewahrt, der Ton wird nicht gespeichert. Auf derselben Seite lassen sie sich herunterladen oder löschen. Ist über die Bewerbung noch nicht entschieden, geht sie zurück an eine Person, die zu einem neuen Interview einladen kann. Nach einem Gespräch kann der Kandidat den mitgeschriebenen Text lesen und bis zur Entscheidung angeben, was darin falsch ist.

## Kündigung

Jede Seite kann eine unterschriebene Vereinbarung beenden. Inhaber oder Admins kündigen im Portal mit **Kündigen**, auf der Startseite für Empfehlungspartner oder auf der Agentenseite. Das Portal zeigt zuerst das Enddatum und kann eine Identitätsprüfung verlangen. Eine Kündigung per Brief oder E-Mail zählt ebenfalls, und eine Person bei Rediacc erfasst sie. Bis zum Enddatum läuft alles wie bisher. Kündigungsfrist und Regeln für die Zeit danach stehen in der Vereinbarung, die als PDF verfügbar bleibt. Kündigt ein Verkaufsagent selbst, kann eine Zahlung zum Vertragsende entfallen, daher lohnt sich vorher ein Blick in diesen Abschnitt.

Nach dem Ende zählen Link und Code keine neuen Kunden mehr, die Liste der Empfehlungen bleibt sichtbar und verdiente Vergütungen bleiben erhalten. Eine Rückkehr ist später möglich, manchmal entscheidet zuerst eine Person.

Ein Konto lässt sich nicht schließen, solange eine Vereinbarung läuft, Geld aussteht oder ein vorgestellter Kunde noch eine Vergütung einbringen kann. Nach dem Ende einer Empfehlungsvereinbarung kann der Inhaber auf diese Vergütungen warten oder auf sie verzichten und das Konto sofort schließen. Der Verzicht lässt sich nicht rückgängig machen. Auf die Provision eines Handelsvertreters kann niemand verzichten, daher bleibt dieses Konto offen, bis keine Provision mehr entstehen kann.

## Rangliste und wie man sie verlässt

Die Seite unter **/account/partner-program/leaderboard** zeigt den eigenen Fortschritt und Abzeichen. Nehmen genug Partner teil, kommen ein Vergleich, dann gemeinsame Meilensteine und später die ersten zehn Partner hinzu, jeweils mit einer Spanne an Kunden. Ein Name erscheint nur, wenn der Partner Ja gesagt hat. Alle anderen stehen dort als „Partner“. Diese Liste beginnt erst nach vorheriger Ankündigung mit Vorschau. Geld oder wer die Kunden sind, zeigt die Seite nie.

Die Frage nach dem Namen kommt bei der Unterschrift. Der Partner wählt den angezeigten Namen, und er darf vom Firmennamen abweichen. Die Antwort lässt sich auf dieser Seite jederzeit mit einem Klick ändern und hat keinen Einfluss auf Vereinbarung oder Vergütung. Eine Person bei Rediacc kann einen Namen zurücknehmen, etwa wenn er zu einem anderen Unternehmen gehört. Die Seite zeigt dann den Grund, und der Partner kann einen anderen Namen wählen.

**Rangliste verlassen** entfernt einen Partner sofort und jederzeit aus der Sicht der anderen. Vertrag und Vergütung bleiben gleich, und **Wieder mitmachen** führt zurück.

## Partner-Chat

Auf der Seite unter **/account/partner-program/chat** beantwortet eine KI Fragen zu Produkt und Partnerprogramm aus der öffentlichen Dokumentation und den Vertriebsleitfäden, mit Links zu den Quellen. Sie kann sich irren, daher lohnt ein Blick auf die verlinkten Seiten. Fragen funktionieren auf Englisch am besten. Kundennamen und Geheimnisse gehören nicht in den Chat, und die Seite erklärt, wie mit dem Text umgegangen wird. Der Chat ist für aktive Partner.

## Weiterempfehlen und profitieren

Die Seite unter **/account/refer** ist für Geschäftskunden da. Aktive Partner teilen stattdessen ihren Partner-Link. Sie wird unter [Abonnement & Lizenzierung](/de/docs/subscription-licensing#refer-and-earn) beschrieben.

## Verwandte Themen

- [Partner-Kunden, Deals und Angebote](/de/docs/partner-portal-customers)
- [Partner-Verwaltung](/de/docs/admin-portal-partners)
- [Abonnement & Lizenzierung](/de/docs/subscription-licensing)
