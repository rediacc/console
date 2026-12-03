---
title: Partner-Portal
description: Dem Rediacc-Partnerprogramm beitreten, das Partnerteam und das Profil verwalten und sich zertifizieren lassen.
category: Guides
tags:
  - account
subcategory: account
order: 15
language: de
sourceHash: "bb7fd0f2e7b2f0e9"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Partner-Portal

Das Partner-Portal ist der Teil des Webportals für Mitglieder des Rediacc-Partnerprogramms, unter **/account/partner**. Es deckt den Beitritt zum Programm, die Zertifizierung, die Verwaltung von Kunden und Evaluierungslizenzen sowie die Registrierung von Deals und das Erstellen von Angeboten ab. Wer sowohl zum Programm als auch zu einem regulären Konto gehört, wählt bei der Anmeldung eines aus und kann in der Seitenleiste wechseln. Ein Konto außerhalb des Programms sieht einen Hinweis, dass Partnerzugang nötig ist. Kunden, Deals und Angebote beschreibt [Partner-Kunden, Deals und Angebote](/de/docs/partner-portal-customers).

## Dem Programm beitreten

1. Öffnen Sie den Link in der Einladungs-E-Mail. Er führt zu **/account/partner/invite/accept**.
2. Der Link tritt der Partnerorganisation bei und führt weiter zum Portal.

Ein Link ohne Token, ein abgelaufener oder ein bereits verwendeter zeigt eine Erklärung. Ein Partner-Administrator kann eine neue Einladung senden.

## Dashboard, Team und Profil

| Seite | Pfad | Zweck |
|---|---|---|
| Dashboard | `/account/partner` | Stufenfortschritt mit den Anforderungen der nächsten Stufe, eine Warnung, wenn Zertifikate innerhalb von 30 Tagen ablaufen, jüngste Deals, Erfolge und die Drill-Serie |
| Team | `/account/partner/team` | Mitglieder und ausstehende Einladungen. Partner-Admins können per geschäftlicher E-Mail **Invite member**, ein Mitglied **Remove** und eine Einladung **Cancel**. Andere Mitglieder sehen nur die Liste |
| Public profile | `/account/partner/profile` | Der Eintrag im öffentlichen Verzeichnis Find a partner. Der Eintrag ist freiwillig. Felder sind Anzeigename, Beschreibung, Logo-URL, Länder, Sprachen und Leistungen. **Save listing** speichert sie |

Ein Administrator genehmigt jeden Eintrag, und die Änderung eines öffentlichen Feldes schickt ihn zur Genehmigung zurück. Nur ein Partner-Admin kann bearbeiten.

## Zertifiziert werden

1. Öffnen Sie **/account/partner/study**. Drei Tracks (Vertrieb, Technik und Clustering) sind Abfolgen von Modulen.
2. Öffnen Sie ein Modul. Seine Lektion enthält interaktive Aktivitäten, und **Mark complete** wird freigeschaltet, nachdem jede Aktivität ausprobiert wurde.
3. Sind die Module eines Tracks abgeschlossen, wird **Take the exam** der nächste Schritt.
4. Öffnen Sie **/account/partner/exam/:track** und wählen Sie **Start exam**. Die Prüfung hat 20 Fragen in 30 Minuten. **Submit exam** wertet sie aus.
5. Ab einer Punktzahl von 10 gilt sie als bestanden und stellt ein Standardzertifikat aus. Ab 17 Punkten wird das Pro-Zertifikat ausgestellt. Nach einem Fehlschlag empfiehlt die Ergebnisansicht Module zur Wiederholung.

Der tägliche Drill unter **/account/partner/drill** besteht aus fünf Fragen pro Tag ohne Timer. Eine falsche Antwort kostet nichts, jede Antwort zeigt eine Erklärung, und die Zusammenfassung zeigt die aktuelle und die längste Serie.

## Zertifikate

Die Seite unter **/account/partner/certificates** listet Zertifikate mit Nummer, Inhaber, Track, Daten und Status. **Download PDF** speichert eines, und **Copy verification link** liefert einen Link, den jeder öffnen kann. Verlängerungsdaten steuern die Warnungen im Dashboard.

Die öffentliche Seite unter **/account/verify** prüft eine Zertifikatsnummer, und **/account/verify/:certificateNumber** öffnet das Ergebnis direkt. Eine Anmeldung ist nicht nötig. Sie zeigt Inhaber, Track, Programm, Status und Daten oder gibt an, dass die Nummer nicht gefunden wurde.

## Vertriebsunterstützung

Der Index unter **/account/partner/enablement** sammelt Gesprächspunkte und Leitfäden: was Rediacc ist, ein Elevator Pitch, Kernfähigkeiten, ein Leitfaden für das Erstgespräch, der Umgang mit Einwänden, die Wettbewerbspositionierung, ein Lösungsauswähler, Produkt versus Services und eine Erläuterung der Preise. Jedes Thema öffnet sich unter **/account/partner/enablement/:slug**.

## Verwandte Themen

- [Partner-Kunden, Deals und Angebote](/de/docs/partner-portal-customers)
- [Partner-Verwaltung](/de/docs/admin-portal-partners)
- [Abonnement & Lizenzierung](/de/docs/subscription-licensing)
