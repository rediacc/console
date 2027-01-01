---
title: "Was uns Einkäufer im ersten NIS2-Prüfzyklus berichtet haben"
description: "Mittelständische NIS2-Einrichtungen bezahlen oft fünf sich überschneidende Werkzeuge und können trotzdem keine Patch- oder Wiederherstellungstests an der aktuellen Produktion vorweisen. Eine Übersicht, welche Posten eine einzige selbst gehostete Steuerungsebene ersetzen kann und welche im Budget bleiben."
author: Rediacc
publishedDate: 2026-05-09T00:00:00.000Z
updatedDate: 2026-12-17
category: guide
tags:
  - nis2
  - buyer-guide
  - compliance
  - cost
  - mid-market
featured: false
language: de
audience: "CFOs, CISOs und Einkäufer bei mittelständischen NIS2-Einrichtungen, die Verträge für Backup, Notfallwiederherstellung, Testdaten oder Compliance verlängern."
readerProblem: "Das Compliance-Budget bezahlt fünf sich überschneidende Werkzeuge, drei Verträge und zwei Audit-Logs, und die Lücken, nach denen ein Prüfer fragt, sind trotzdem offen."
benefit: "Backup, Notfallwiederherstellung, Produktionskopien für Tests und Wiederherstellung in einem selbst gehosteten Produkt, mit weniger Registereinträgen und einer klaren Liste dessen, was im Budget bleibt."
proofSource:
  - packages/www/src/content/docs/en/backup-restore.md
  - packages/www/src/content/docs/en/backup-restore-verify.md
  - packages/www/src/content/docs/en/cross-backup.md
  - packages/www/src/content/docs/en/legal-nis2-dora.md
  - packages/www/src/content/blog/en/i-tested-rediacc-against-the-pocketos-incident.mdx
sourceHash: "c4870fd87350c849"
sourceCommit: "a1bc5dcac4aac75431173faecba0f9c5aa26b299"
translatedFrom: en
---

> **Kurzfassung.** Mittelständische NIS2-Einrichtungen bezahlen oft fünf Sicherheits- und Datenwerkzeuge, die sich überschneiden, und können einem Prüfer trotzdem keinen Patch- oder Wiederherstellungstest an der aktuellen Produktion zeigen. Wer den Teil dieses Stacks, der die Datenebene betrifft, durch ein einziges selbst gehostetes Produkt ersetzt, streicht bis zu vier Posten samt ihren Registereinträgen. Die Kosten für GRC, Zertifizierung, Schulung, Pen-Tests und SOC bleiben.
>
> - **Für wen:** CFOs, CISOs und Einkäufer, die Verträge für Backup, Notfallwiederherstellung, Testdaten oder Compliance neu verhandeln.
> - **Das Problem:** Backup, Notfallwiederherstellung, Testdaten, Pen-Tests und GRC werden getrennt eingekauft, überschneiden sich und lassen dieselben Lücken offen.
> - **Das Ergebnis:** ein Produkt für Backup, Notfallwiederherstellung, Produktionskopien und Wiederherstellung, ein Registereintrag dafür und eine klare Liste dessen, was im Budget bleibt.
> - **Eine Zahl:** Ein Produktions-Repository mit 128 GB war in [unserem PocketOS-Test](/de/blog/i-tested-rediacc-against-the-pocketos-incident) von Anfang bis Ende in 7,2 Sekunden kopiert. Genau das macht wöchentliche Tests mit echten Daten bezahlbar.

## Das Problem

Im Dezember 2025 verschickte das BSI in Deutschland 47 förmliche Schreiben an Einrichtungen, die es als NIS2-pflichtig, aber nicht registriert einstufte, und ANSSI in Frankreich sowie ACN in Italien begannen ähnliche Aktionen. Die erste Welle mittelständischer Einrichtungen ging mit einem Sicherheits-Stack in ihren ersten NIS2-Prüfzyklus, der gekauft wurde, bevor NIS2 auf irgendeiner Folie stand.

### Die Gesamtzahl

Die Studie von Frontier Economics für die Europäische Kommission aus dem Jahr 2024 bezifferte die direkten jährlichen Kosten der NIS2-Compliance in der EU auf 31,2 Milliarden EUR, verteilt auf rund 160.000 Einrichtungen. Pro Organisation ergibt das einen Bereich von 150.000 bis 250.000 EUR, wobei Branche und Größe die Spanne bestimmen. Etwa 35 bis 45 Prozent entfallen auf Werkzeuge; Personal, Schulung, Zertifizierung und Prüfung machen den Großteil des Rests aus. Kein Werkzeuganbieter senkt den Anteil für Personal und Zertifizierung. Wer verspricht, die NIS2-Kosten zu halbieren, rechnet daher meist nur mit dem Posten für Werkzeuge.

### Der Stack aus fünf Werkzeugen

Ein typischer Stack im Mittelstand umfasst fünf Kategorien. Typische jährliche Spannen im Mittelstand:

1. **Backup.** 15.000 bis 60.000 EUR. Meist der älteste Posten.
2. **Ausweichstandort oder DR-as-a-Service.** 8.000 bis 35.000 EUR. Selten getestet; das Runbook ist mehr Hoffnung als Gewohnheit.
3. **Testdaten oder Maskierung.** 25.000 bis 90.000 EUR für lizenzierte Werkzeuge. Viele Teams lassen das weg und verlassen sich stattdessen auf Staging.
4. **Pen-Tests.** 15.000 bis 80.000 EUR, automatisiert oder durch Menschen. Die meisten Teams testen ein- oder zweimal im Jahr.
5. **GRC-Plattform.** 12.000 bis 60.000 EUR, für Lieferantenregister, Kontrollnachweise und Nachweissammlung.

Die fünf Verträge sprechen selten miteinander. Die Audit-Logs sind getrennt, die Exit-Pläne werden getrennt geschrieben, und die Anbieterprüfungen erledigen verschiedene Personen.

### Wo es sich überschneidet und wo Lücken bleiben

Backup überschneidet sich mit Notfallwiederherstellung (die meisten Backup-Anbieter verkaufen DR) und mit Testdaten (Instant-Mount-Funktionen decken einen Teil des Testdatenbedarfs ab). Pen-Tests und automatisierte Tests werden sowohl als Alternativen als auch als Ergänzungen verkauft. GRC lässt sich mit allem integrieren, unterschiedlich tief, was die Frage aufwirft, welcher Nachweis maßgeblich ist.

Die Lücken wiegen schwerer, denn genau sie bringt NIS2 ans Licht:

- **Patch-Validierung mit echten Produktionsdaten.** Backup-Werkzeuge testen an einem wiederhergestellten Backup; Maskierungswerkzeuge verlieren die Konfiguration; Pen-Tests zielen meist auf Staging.
- **Kontinuierlicher Wirksamkeitsnachweis.** Artikel 21(2)(f) erwartet mehr als einen jährlichen Test, und keine der fünf Kategorien liefert von Haus aus wöchentliche Nachweise (siehe [kontinuierliche Wirksamkeit](/de/blog/nis2-effectiveness-without-theatre)).
- **Wildwuchs im Register.** Jeder Anbieter bringt seinen eigenen AVV, seine Unterauftragsverarbeiter und seinen Exit-Plan mit (siehe den [Beitrag zur Lieferkette](/de/blog/nis2-supply-chain-self-hosted)).
- **Meldungen nach Artikel 23.** Die Berichte nach 24 Stunden, 72 Stunden und einem Monat brauchen ein SIEM, ein SOC und eine Person, die weiß, wie man meldet.

## Was sich ändert

Rediacc deckt die Kategorien der Datenebene mit einem Produkt ab, das auf den eigenen Servern des Kunden läuft:

- **Backup.** Geplante Snapshots, im laufenden oder gestoppten Zustand, auf eine zweite Maschine oder in von Rediacc gehosteten Speicher, der nur verschlüsselte Daten erhält. Nach dem ersten Lauf werden nur geänderte Daten hochgeladen, und die Aufbewahrung wird pro Repository festgelegt ([Backup und Wiederherstellung](/de/docs/backup-restore)).
- **Notfallwiederherstellung.** Dieselben Backups lassen sich auf jeder per SSH erreichbaren Maschine mit einem unterstützten Linux wiederherstellen, und `rdc repo migrate orders --to spare` verschiebt ein Repository zwischen Maschinen. Der Ausweichstandort kann ein weiterer gemieteter Server oder ein eigenes Rack sein, ohne Cloud eines DR-Anbieters im Datenpfad ([Cross-Backup-Strategie](/de/docs/cross-backup)).
- **Produktionskopien für Tests.** Ein Fork ist eine vollständige Kopie eines Repositorys (Daten, Konfigurationen, Container), in Sekunden erstellt und vom Original isoliert ([Risikofreie Upgrades](/de/docs/risk-free-upgrades)).
- **Belegte Wiederherstellung.** `rdc backup verify orders --restore-test` stellt einen Snapshot unter einem Wegwerfnamen wieder her und vergleicht ihn. Der Nachweis ist also eine Wiederherstellung, die funktioniert hat, und nicht eine Datei, die hochgeladen wurde ([Backups prüfen und reparieren](/de/docs/backup-restore-verify)).

Das sind vier Kategorien (Backup, Notfallwiederherstellung, Testdaten, Sofortwiederherstellung) in einer Lizenz, mit einer Reihe von Upgrade-Entscheidungen und einem Registereintrag.

## So sieht es aus

Ein Beispielszenario. Firma und alle Zahlen sind erfunden, um die Form der Änderung zu zeigen, und keine Messergebnisse: ein Fertigungsbetrieb mit 250 Beschäftigten, eingestuft als wichtige Einrichtung, Produktion auf 4 bis 6 Servern, ein Sicherheitsteam aus drei Personen.

**Vorher:**

- Backup-Lizenz, 24.000 EUR pro Jahr
- DR-as-a-Service vom selben Anbieter, 12.000 EUR pro Jahr
- Ein selbst gebautes Dump-und-Kopier-Skript für Testdaten, ohne Lizenzkosten, aber alle zwei Wochen einen halben Tag Arbeitszeit einer Person
- Jährlicher Pen-Test, 22.000 EUR
- GRC-Plattform, 18.000 EUR pro Jahr

**Nachher:**

- Ein Rediacc-Abonnement für die selbst gehosteten Workloads (die Tarife stehen auf der [Preisseite](/de/pricing))
- Die vorhandenen IaaS-Server für Primär- und Sekundärsystem, die ohnehin im Budget stehen
- Pen-Test und GRC-Plattform bleiben, wie sie sind
- Das Testdaten-Skript wird stillgelegt, und der halbe Tag alle zwei Wochen fließt in eine wöchentliche Übung an einer frischen Produktionskopie

In diesem Szenario sinkt der Abschnitt der Datenebene im Lieferantenregister von fünf Einträgen auf zwei (die Softwarelizenz und der IaaS-Anbieter), und die Wiederherstellung wandert von einem jährlichen Test zu wöchentlichen Wiederherstellungen, die als `proven` markiert werden. Jede Vertragslandschaft ist anders; die Übung lohnt sich mit den echten Verträgen, bevor eine Entscheidung fällt.

## Belege

- **Kopiergeschwindigkeit:** 7,2 Sekunden von Anfang bis Ende für ein Produktions-Repository mit 128 GB ([PocketOS-Test](/de/blog/i-tested-rediacc-against-the-pocketos-incident)). Hardware und Aufbau verändern die Zahl.
- **Nachweis der Wiederherstellung:** Der Zustand `proven` wird nur durch eine Prüfung gesetzt, die echten Inhalt mit der Passphrase geöffnet hat ([Backups prüfen und reparieren](/de/docs/backup-restore-verify)).
- **Abdeckung nach Artikeln:** Die öffentliche Zuordnung, was Rediacc für jeden Artikel von NIS2 und DORA leistet, steht unter [NIS2 und DORA](/de/docs/legal-nis2-dora).

## Grenzen

Die rechte Spalte ist länger als die linke. So sieht ehrlicherweise aus, was NIS2 kostet.

| Entfällt durch Rediacc | Bleibt im Budget, Posten für Posten |
|---|---|
| Lizenz des Backup-Anbieters | GRC-Plattform für Lieferantenregister, Kontrollnachweise, Nachweissammlung und Unterstützung bei SOC-2- oder ISO-27001-Audits |
| Vertrag für den Ausweichstandort oder DR-as-a-Service | Zertifizierungsaudits (ISO 27001, SOC 2, BSI C5); Rediacc selbst ist noch nicht zertifiziert |
| Lizenz für Testdaten oder Maskierung | Schulung und Sensibilisierung des Personals (Artikel 21(2)(g)) |
| Instant-Recovery-Lizenz beim Backup-Anbieter | Unternehmensweite MFA; Rediacc bietet 2FA per Authenticator-App für das eigene Portal, keine MFA-Plattform für das Unternehmen |
| | Pen-Tests; Rediacc liefert die Zielumgebung, nicht das Testen |
| | SIEM und SOC für Artikel 23; in den kostenpflichtigen Tarifen ergänzt Rediacc eine Vorfallszeitleiste (Flow-Aufzeichnungen und signierte Entwürfe der gestuften Berichte sind geplant), nicht aber die operative Meldeebene |
| | Der IaaS-Anbieter; Rediacc läuft auf Infrastruktur, nicht an ihrer Stelle |
| | Die Menschen, die das Programm betreiben |

Maskierung wird auch dort nicht ersetzt, wo ein Team anonymisierte Daten für Entwickler außerhalb der Vertrauensgrenze der Produktion braucht: Ein Fork ist eine Kopie der Produktion, mit den Daten der Produktion. Ein Käufer, der daraus schließt, dass Rediacc die GRC-Plattform ersetzt, wird den Prüfer enttäuschen; die beiden erledigen unterschiedliche Aufgaben.

## Nächster Schritt

Listen Sie die drei größten Sicherheits- und Infrastrukturposten des letzten Jahres auf, ordnen Sie sie den fünf Kategorien oben zu und prüfen Sie, welche der Posten auf der Datenebene [Backup und Wiederherstellung](/de/docs/backup-restore) und die [Cross-Backup-Strategie](/de/docs/cross-backup) abdecken würden. Die kommerziellen Bedingungen stehen unter [Abonnement und Lizenzierung](/de/docs/subscription-licensing).
