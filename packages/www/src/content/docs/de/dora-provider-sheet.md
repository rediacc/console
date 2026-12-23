---
title: "DORA-Anbieterdatenblatt"
description: "Anbieterangaben, die ein Finanzunternehmen in sein DORA-Informationsregister übernimmt: rechtliche Identität, Dienste, Datenstandorte, Unterauftragnehmer, Kündigungs- und Benachrichtigungsfristen und anwendbares Recht."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 9
language: de
sourceHash: "b9b586bdb0b8506b"
sourceCommit: "54a95e4e9723196587d88381ced36b0292ce7682"
---

Dieses Datenblatt führt auf, was ein Finanzunternehmen im Anwendungsbereich der [Verordnung (EU) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) üblicherweise über einen IKT-Drittdienstleister in sein Informationsregister übernimmt (Durchführungsverordnung (EU) 2024/2956, Vorlagen B_02.02, B_05.01 und B_05.02). Es beschreibt, was Rediacc heute bereitstellt. Geplante, noch nicht ausgelieferte Punkte sind als geplant gekennzeichnet. Die Einstufung des Dienstes, die Kritikalitätsbewertung und das Register selbst liegen beim Finanzunternehmen. Die Zuordnung zu den Vorschriften steht unter [NIS2 und DORA](/de/docs/legal-nis2-dora).

## Anbieteridentität

| Feld | Wert |
|---|---|
| Rechtlicher Name | {{legalName}} |
| Registrierungsland | Estland |
| Register | {{registerName}} |
| Registrierungscode | {{registryCode}} |
| EUID | Wird mit dem Auszug aus dem estnischen Unternehmensregister abgeglichen; auf Anfrage erhältlich |
| Umsatzsteuer-Identifikationsnummer | {{vatNumber}} |
| Registrierte Adresse | {{addressLine1}}, {{addressLine2}}, Tallinn, Harju maakond, 10115, Estland |
| LEI | Keine vorhanden; auf Anfrage verfügbar |

## Dienste und Datenstandorte

### Dienste und Registertypen

| Dienst | Was es ist | Registertyp des Dienstes |
|---|---|---|
| Gehosteter Account-Dienst | Das Account-Portal und die API unter `<region>.rediacc.cloud`: Anmeldung, Organisationen, Abonnements, Lizenzausstellung, verschlüsselte Konfigurationsspeicherung, gehosteter Backup-Speicher und Vorfallprotokolle. | S19, gehosteter Dienst |
| On-Premise-Software | Die `rdc`-CLI und der Rediacc-Agent auf dem Server, betrieben vom Finanzunternehmen auf eigenen Maschinen. Repository-Daten bleiben auf diesen Maschinen. | S13 (Softwarelizenz), bei zugekauftem Support zusätzlich S03 (IKT-Projektmanagement und Support) |

Welche Zeilen zutreffen, hängt davon ab, was das Finanzunternehmen nutzt. Die Registertypen sind ein Zuordnungsvorschlag. Die endgültige Wahl trifft das Unternehmen nach seinen eigenen Registerregeln.

### On-Premise-Option

Repositories, ihre Docker-Daemons und ihre Daten laufen auf Maschinen, die das Finanzunternehmen selbst betreibt, und `rdc` erreicht sie per SSH. Laufende Repository-Daten werden von Rediacc nicht verarbeitet. Gehostete Backups werden, sofern genutzt, von Rediacc gespeichert, verschlüsselt mit Schlüsseln, die der Kunde hält. Der gehostete Account-Dienst bleibt für Lizenz-, Konfigurations- und Backup-Funktionen optional. Siehe [Architektur](/de/docs/architecture) und [Datensouveränität](/de/docs/legal-data-sovereignty).

### Datenstandorte

Ein Account liegt in genau einer Region und bleibt dort. Die Region wird bei der Registrierung gewählt und lässt sich danach nicht mehr ändern.

| Region | Domain | Standort | Platzierungsgarantie |
|---|---|---|---|
| Europa | `eu.rediacc.cloud` | Europäische Union | Speicher für Konfiguration, gehostete Backups und Audit-Dateien unter EU-Rechtsordnung, durchgesetzt von Cloudflare. Die Platzierung der Datenbank ist ein Standorthinweis. |
| Vereinigte Staaten | `us.rediacc.cloud` | Östliches Nordamerika | Standorthinweise, nach bestem Bemühen |
| Asien-Pazifik | `asia.rediacc.cloud` | Asien-Pazifik | Standorthinweise, nach bestem Bemühen |

Die Standorte sind Cloudflare-Regionen, keine benannten Rechenzentren. Transaktions-E-Mails für die Region Asien-Pazifik werden über den EU-Endpunkt versendet. Einzelheiten stehen unter [Datenregionen](/de/docs/data-regions).

## Unterauftragnehmer und Fristen

### Unterauftragnehmer

Die Liste entspricht Abschnitt 7 der [Auftragsverarbeitungsvereinbarung](/de/data-processing-agreement). Alle Einträge sind direkte Unterauftragnehmer von Rediacc (Rang 1 in der Kette). Die Auftragsverarbeitungsvereinbarung nennt keinen tieferen Rang.

| Unterauftragnehmer | Land | Rang | Funktion |
|---|---|---|---|
| Cloudflare, Inc. | Vereinigte Staaten; globales Netzwerk | 1 | Hosting des Account-Portals und der API (Workers), der Account-Datenbank (D1), des gehosteten Backup- und Objektspeichers (R2), Auslieferung von Inhalten, DNS und Bot-Schutz für Formulare (Turnstile) |
| Amazon Web Services, Inc. (Amazon Simple Email Service) | Die AWS-Region, die die Account-Region bedient | 1 | Versand von Transaktions-E-Mails wie Anmeldelinks, Benachrichtigungen und Rechnungen |
| Hostinger | Europäische Union (virtuelle Server) | 1 | Telemetrie- und Observability-Endpunkt, der Telemetriedaten und Dienstprotokolle entgegennimmt |

Ein Modellanbieter, den ein Kunde an einen KI-Agenten anbindet, ist kein Unterauftragnehmer, weil Rediacc ihn weder auswählt noch anweist.

### Fristen

| Ereignis | Frist |
|---|---|
| Hinzufügen oder Ersetzen eines Unterauftragnehmers | Mindestens 30 Tage vor der Änderung, durch Aktualisierung der Auftragsverarbeitungsvereinbarung und Benachrichtigung an die Account-E-Mail-Adresse. Ein begründeter Widerspruch innerhalb dieser Frist kann zur Kündigung der betroffenen Dienste mit Erstattung vorausbezahlter Gebühren führen. |
| Wesentliche Änderung der Nutzungsbedingungen | Mindestens 30 Tage vor Inkrafttreten |
| Preisänderung | 30 Tage, wirksam zu Beginn des nächsten Abrechnungszeitraums |
| Abhilfe bei einem wesentlichen Verstoß vor der Kündigung | 30 Tage nach schriftlicher Mitteilung |
| Export der Account-Daten nach Vertragsende | Innerhalb von 30 Tagen, danach Löschung aus den aktiven Systemen |
| Sicherheitsvorfall bei Rediacc | Frühwarnung innerhalb von 24 Stunden, Meldung innerhalb von 72 Stunden und Abschlussbericht innerhalb eines Monats nach der Meldung, gerechnet ab Kenntnis von Rediacc. Siehe [Reaktion auf Sicherheitsvorfälle](/de/docs/security-incident-response). |

Eine Erstmeldung nach bestem Bemühen binnen 4 Stunden nach Kenntnis von Rediacc für Organisationen mit DORA-Profil ist geplant und noch nicht ausgeliefert. Sie bleibt ein Bemühen und keine Zusage, bis eine benannte Vertretung und ein zweiter Alarmweg bestehen. Bis dahin gilt die Frühwarnung innerhalb von 24 Stunden für alle Organisationen.

## Anwendbares Recht

Auf die Nutzungsbedingungen findet das Recht der Republik Estland Anwendung. Vorbehaltlich der Streitbeilegungsregeln der Nutzungsbedingungen ist das Bezirksgericht Harju (Harju Maakohus) in Tallinn ausschließlich zuständig. Der Abschnitt zur Schiedsgerichtsbarkeit gilt nur für Kunden, deren Hauptgeschäftssitz in den Vereinigten Staaten liegt.

## Vorfallmeldungen und Kontakt

### Kontakt bei Vorfällen

| Zweck | Kontakt |
|---|---|
| Sicherheitsvorfälle und Meldungen von Schwachstellen | [security@rediacc.com](mailto:security@rediacc.com) |
| Fragen zu Vertrag, Datenschutz und Unterauftragnehmern | [contact@rediacc.com](mailto:contact@rediacc.com) |

Vorfallmeldungen von Rediacc erreichen die Inhaber, die Administratoren und den Sicherheitskontakt einer betroffenen Organisation im Portal und per E-Mail. Eine eigene DORA-Kontaktadresse pro Organisation ist geplant und noch nicht ausgeliefert.

### Geplant und noch nicht ausgeliefert

- Eine Erstmeldung nach bestem Bemühen binnen 4 Stunden nach Kenntnis für Organisationen mit DORA-Profil.
- Eine DORA-Kontaktadresse pro Organisation als Empfänger von Vorfallmeldungen.
- Entwürfe von DORA-Vorfallberichten in den Vorlagen der Kommission, für die eigene Berichterstattung des Finanzunternehmens.
- Der Identifikationsblock von Rediacc (rechtlicher Name, Registrierungscode, EUID, LEI, falls vorhanden) auf jeder Vorfallmeldung.

### Was beim Finanzunternehmen bleibt

- Das Informationsregister und seine Kritikalitätsbewertung.
- Die Klassifizierung von Vorfällen und die Entscheidung, was bei der zuständigen Behörde gemeldet wird.
- Vertragsbedingungen über dieses Datenblatt hinaus, das Testprogramm und Informationen für das Leitungsorgan.
