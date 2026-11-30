---
title: Partner-Portal
description: Wofür jede Seite des Rediacc-Partner-Portals dient, vom Dashboard und Lernprogramm bis zu Kunden, Deals und Angeboten.
category: Guides
tags:
  - account
subcategory: account
order: 15
language: de
sourceHash: "80b3664c74935763"
sourceCommit: "867582c249fd917dd766a955c238a4996da14ce3"
---

# Partner-Portal

Das Partner-Portal ist der Teil des Web-Portals für Mitglieder des Rediacc-Partnerprogramms, unter **/account/partner**. Es deckt vier Aufgaben ab: dem Programm beitreten, sich zertifizieren lassen, Kunden und ihre Evaluierungslizenzen verwalten sowie Deals registrieren und Angebote erstellen. Wer sowohl zum Programm als auch zu einem regulären Konto gehört, wählt bei der Anmeldung eines davon und kann in der Seitenleiste wechseln. Ein Konto außerhalb des Programms sieht einen Hinweis, dass Partnerzugang nötig ist.

Jeder Abschnitt unten ist eine Seite, mit ihrem Zweck und ihren wichtigsten Aktionen.

## Partner-Einladung annehmen

Die Seite unter **/account/partner/invite/accept** schließt die Einladung in eine Partnerorganisation ab. Der Link in der Einladungs-E-Mail enthält ein Token, und sein Öffnen tritt dem Programm bei und führt weiter ins Portal. Ein Link ohne Token, abgelaufen oder bereits verwendet, zeigt eine Erklärung, und ein Partner-Administrator kann eine neue Einladung senden.

## Partner-Dashboard

Das Dashboard unter **/account/partner** fasst den Stand des Partners zusammen: Fortschritt zur nächsten Stufe mit deren Anforderungen, eine Warnung, wenn Zertifikate innerhalb von 30 Tagen ablaufen, aktuelle Deals, erreichte Erfolge und die aktuelle Übungsserie. Es ist der Ausgangspunkt, um zu entscheiden, was als Nächstes ansteht, etwa ein Zertifikat zu erneuern, um die Stufe zu halten.

## Partner-Team

Die Teamseite unter **/account/partner/team** listet die Mitglieder der Partnerorganisation und ihre offenen Einladungen. Partner-Admins können **Mitglied einladen** (per Geschäfts-E-Mail), ein Mitglied **Entfernen** und eine Einladung **Abbrechen**. Andere Mitglieder sehen nur die Liste.

## Öffentliches Profil

Die Profilseite unter **/account/partner/profile** steuert den Eintrag des Unternehmens im öffentlichen Verzeichnis „Partner finden“. Die Aufnahme ist freiwillig. Die Felder sind Anzeigename, Beschreibung, Logo-URL, bediente Länder, Sprachen und Leistungen, und **Eintrag speichern** sichert sie. Ein Administrator genehmigt jeden Eintrag, und die Änderung eines öffentlichen Felds schickt ihn erneut zur Genehmigung. Nur ein Partner-Admin kann bearbeiten.

## Lernprogramm

Die Lernseite unter **/account/partner/study** listet die Tracks Vertrieb, Technik und Clustering, jeweils eine Folge von Modulen. Sie ist der Weg zur Zertifizierung: Zuerst werden die Module eines Tracks abgeschlossen, dann ist **Prüfung ablegen** der nächste Schritt. Jedes Modul zeigt seinen Fortschritt, und ein Track ohne veröffentlichte Module weist darauf hin.

## Lernmodul

Eine Modulseite unter **/account/partner/study/:track/:moduleId** enthält den Lerninhalt und seine interaktiven Aufgaben. **Als abgeschlossen markieren** wird frei, sobald jede Aufgabe ausprobiert wurde, und Zurück und Weiter führen durch den Track.

## Tägliche Übung

Die Übung unter **/account/partner/drill** besteht aus fünf kurzen Fragen am Tag, die das Produktwissen frisch halten. Es gibt keinen Timer, und eine falsche Antwort kostet nichts. Jede Antwort zeigt eine Erklärung, die Zusammenfassung zeigt die Punktzahl sowie die aktuelle und die längste Serie. Ist die Übung des Tages erledigt, bittet die Seite, morgen wiederzukommen.

## Zertifizierungsprüfung

Die Prüfungsseite unter **/account/partner/exam/:track** führt die Prüfung eines Tracks durch: 20 Fragen in 30 Minuten, zum Bestehen sind 17 richtige Antworten nötig. **Prüfung starten** startet den Timer, **Prüfung abgeben** wertet sie aus. Die Ergebnisansicht zeigt die Punktzahl und empfiehlt nach einem Fehlversuch Module zur Wiederholung. Mit dem Bestehen wird ein Zertifikat ausgestellt.

## Zertifikate

Die Zertifikatsseite unter **/account/partner/certificates** listet erworbene Zertifikate mit Nummer, Inhaber, Track, Ausstellungs- und Ablaufdatum und Status. **PDF herunterladen** speichert das Zertifikat, **Bestätigungslink kopieren** liefert einen Link, den jeder auf der Bestätigungsseite öffnen kann. Die Erneuerungsdaten bestimmen die Stufenwarnungen im Dashboard.

## Zertifikat überprüfen

Die öffentliche Seite unter **/account/verify** prüft eine Zertifikatsnummer, und ein Link der Form **/account/verify/:certificateNumber** öffnet das Ergebnis direkt. Sie braucht keine Anmeldung und zeigt Inhaber, Track, Programm, Status, Ausstellungs- und Ablaufdatum oder meldet, dass die Nummer nicht gefunden wurde. Sie ist für Kunden gedacht, die einen Nachweis wollen, dass ein Partner zertifiziert ist.

## Vertriebsunterstützung

Der Index der Vertriebsunterstützung unter **/account/partner/enablement** sammelt Argumentationshilfen und Leitfäden zum Vorstellen und Verkaufen von Rediacc: was Rediacc ist, ein Elevator Pitch, Kernfunktionen, ein Leitfaden fürs Erstgespräch, Umgang mit Einwänden, Wettbewerbspositionierung, ein Lösungsfinder, Produkt gegenüber Services und eine Erklärung der Preise.

## Unterstützungsseite

Ein Leitfaden unter **/account/partner/enablement/:slug** zeigt eines dieser Themen vollständig, mit einem Link zurück zum Index. Ein unbekannter Slug zeigt den Hinweis „Seite nicht gefunden“.

## Kunden

Die Kundenseite unter **/account/partner/customers** listet die vom Partner betreuten Organisationen, mit Suche nach Firma oder Ansprechpartner. **Kunde hinzufügen** verlangt Firma, Namen des Ansprechpartners und optional dessen E-Mail. Das Hinzufügen eines Kunden sendet keine E-Mail: Der Ansprechpartner erhält einen Anmeldelink, wenn das erste Angebot ausgestellt wird. Ein Kunde gehört nur einem Partner, und eine fehlende E-Mail des Ansprechpartners lässt sich einmalig in der Liste nachtragen.

## Kundendetails

Die Seite unter **/account/partner/customers/:id** zeigt die Kontaktdaten und Evaluierungslizenzen eines Kunden. **Anmeldelink senden** schickt dem Kunden per E-Mail einen Anmeldelink. **Evaluierungslizenz ausstellen** erstellt eine Evaluierungslizenz für eine gewählte Zahl von Tagen bis zu einem Maximum, mit einer aktiven Lizenz pro Kunde und einer Obergrenze für gleichzeitige. Jede Lizenz lässt sich herunterladen, dem Kunden erneut per E-Mail senden oder widerrufen, womit der Zugang des Kunden endet. Der Kunde sieht sie im Tab „Tests“, der in [Abonnement & Lizenzierung](/de/docs/subscription-licensing) beschrieben ist.

## Deals

Die Dealseite unter **/account/partner/deals** listet registrierte Deals mit Nummer, Kunde, Wert, Status und Schutzfrist, filterbar nach Status und durchsuchbar nach Kunde oder Nummer. Die Registrierung eines Deals schützt die Marge des Partners bei einer Opportunity für eine Frist von 90 Tagen, sobald der Deal genehmigt ist.

## Deal registrieren

Das Formular unter **/account/partner/deals/new** reicht eine Opportunity zur Genehmigung ein. Es verlangt einen bestehenden oder neuen Kunden (Firma und Domain), Wert und Währung, ein voraussichtliches Abschlussdatum mit einem Mindestabstand in Tagen und eine Beschreibung. Verlängerungen können nicht als neue Deals registriert werden.

## Deal-Details

Die Seite unter **/account/partner/deals/:id** zeigt Beschreibung, Statusverlauf, Schutzfrist und verknüpfte Angebote eines Deals. Solange der Deal genehmigt ist und in der Schutzfrist liegt, gilt der Rabatt für registrierte Deals auf die damit verknüpften Angebote. **Als gewonnen markieren** und **Als verloren markieren** halten das Ergebnis fest, und nur solange die Schutzfrist noch läuft.

## Angebote

Die Angebotsseite unter **/account/partner/offers** listet Kundenvorschläge mit Angebotsnummer, Status und letzter Änderung. **Neues Angebot** verlangt einen Angebotsnamen und einen Kunden. Jede Zeile lässt sich öffnen, duplizieren, nach der Ausstellung archivieren oder als Entwurf löschen.

## Angebotsersteller

Der Ersteller unter **/account/partner/offers/:id** konfiguriert ein Angebot Abschnitt für Abschnitt: Einrichtung, Kapazität, Funktionen, Schulung, Support, Migration, Wiederherstellung, Sicherheit, Freischaltungen und Rabatt. Die Adresse `/account/partner/offers/:id/:section` öffnet einen bestimmten Abschnitt. Änderungen werden automatisch gespeichert, und im Rabattabschnitt lässt sich ein registrierter Deal verknüpfen. **Angebot ausstellen** friert einen Snapshot ein, vergibt eine Angebotsnummer und macht das Angebot schreibgeschützt.

## Angebotsvorschlag

Der Vorschlag unter **/account/partner/offers/:id/proposal** ist die kundenseitige Darstellung eines Angebots. **PDF herunterladen** erzeugt das Dokument zum Versand, und **Zurück zum Ersteller** führt zum Ersteller zurück.
