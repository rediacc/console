---
title: "DORA-Anbieterdatenblatt"
description: "Anbieterangaben, die ein Finanzunternehmen in sein DORA-Informationsregister übernimmt: rechtliche Identität, Dienste, Datenstandorte, Unterauftragnehmer, Kündigungs- und Benachrichtigungsfristen und anwendbares Recht."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 9
language: de
sourceHash: "2e99d5a345f79c07"
sourceCommit: "2b5621aa9cf3a073908565597158f5d76ffa6097"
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
| LEI | Keine vorhanden |

## Dienste und Datenstandorte

### Dienste und Registertypen

| Dienst | Was es ist | Registertyp des Dienstes |
|---|---|---|
| Gehosteter Account-Dienst | Das Account-Portal und die API unter `<region>.rediacc.cloud`: Anmeldung, Organisationen, Abonnements, Lizenzausstellung, verschlüsselte Konfigurationsspeicherung, gehosteter Backup-Speicher, Vorfallprotokolle, der gehostete Befehlsdienst und der KI-Assistent. | S19, gehosteter Dienst |
| On-Premise-Software | Die `rdc`-CLI und der Rediacc-Agent auf dem Server, betrieben vom Finanzunternehmen auf eigenen Maschinen. Repository-Daten bleiben auf diesen Maschinen. | S13 (Softwarelizenz), bei zugekauftem Support zusätzlich S03 (IKT-Projektmanagement und Support) |

Welche Zeilen zutreffen, hängt davon ab, was das Finanzunternehmen nutzt. Die Registertypen sind ein Zuordnungsvorschlag. Die endgültige Wahl trifft das Unternehmen nach seinen eigenen Registerregeln.

### On-Premise-Option

Repositories, ihre Docker-Daemons und ihre Daten laufen auf Maschinen, die das Finanzunternehmen selbst betreibt, und `rdc` erreicht sie per SSH. Daten laufender Repositories verarbeitet Rediacc nur dort, wo das Unternehmen [den gehosteten Befehlsdienst](/de/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) oder den KI-Assistenten nutzt. Gehostete Backups werden, sofern genutzt, von Rediacc gespeichert, verschlüsselt mit Schlüsseln, die der Kunde hält. Der gehostete Account-Dienst bleibt für Lizenz-, Konfigurations- und Backup-Funktionen optional. Siehe [Architektur](/de/docs/architecture) und [Datensouveränität](/de/docs/legal-data-sovereignty).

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
| Cloudflare, Inc. | Vereinigte Staaten; globales Netzwerk | 1 | Hosting des Kontoportals und der API (Workers), der Kontodatenbank (D1), des von Rediacc gehosteten Backup-Speichers und des Objektspeichers (R2), Auslieferung von Inhalten, DNS, Bot-Schutz für Formulare (Turnstile), die Container des gehosteten Befehlsdienstes und des KI-Assistenten sowie die Speicherung der Aktivitätsberichte (Analytics Engine). Nur wenn der Kunde den Text zu Rediacc AI angenommen hat: Weitergabe des Chats an Anthropic (AI Gateway) und das Protokoll dieser Aufrufe, ohne Fragen und Antworten |
| Amazon Web Services, Inc. (Amazon Simple Email Service) | Die AWS-Region, die die Account-Region bedient | 1 | Versand von Transaktions-E-Mails wie Anmeldelinks, Benachrichtigungen und Rechnungen |
| Hostinger | Europäische Union (virtuelle Server) | 1 | Telemetrie- und Observability-Endpunkt, der Telemetriedaten und Dienstprotokolle entgegennimmt |
| Anthropic Ireland, Limited | Irland; Verarbeitung in den Vereinigten Staaten, Europa, Asien und Australien, Speicherung in den Vereinigten Staaten; für Sicherheitsprüfungen, Support und Sicherheitsvorfälle auch in anderen Ländern, in denen Anthropic oder sein Konzern arbeitet | 1 | Nur wenn der Kunde den Text zu Rediacc AI angenommen hat: Beantwortung des Chats mit einem KI-Modell |

Ein Modellanbieter, den ein Kunde mit dem KI-Assistenten oder mit seinem eigenen KI-Agenten verbindet, ist kein Unterauftragnehmer, weil der Kunde ihn auswählt und den Vertrag mit ihm hat. Die Anbieter von Rediacc AI sind Unterauftragnehmer, weil Rediacc sie auswählt und den Vertrag mit ihnen hat.

### Fristen

| Ereignis | Frist |
|---|---|
| Hinzufügen oder Ersetzen eines Unterauftragnehmers | Mindestens 30 Tage vor der Änderung, durch Aktualisierung der Auftragsverarbeitungsvereinbarung und Benachrichtigung an die Account-E-Mail-Adresse. Ein begründeter Widerspruch innerhalb dieser Frist kann zur Kündigung der betroffenen Dienste mit Erstattung vorausbezahlter Gebühren führen. Bei Rediacc AI genehmigt ein Inhaber oder Administrator die beiden in dessen Text genannten Unternehmen, indem er ihn annimmt, und sie können ab diesem Zeitpunkt arbeiten. |
| Wesentliche Änderung der Nutzungsbedingungen | Mindestens 30 Tage vor Inkrafttreten |
| Preisänderung | Mindestens 30 Tage (monatlich) bzw. 60 Tage (jährlich) vor dem Abrechnungszeitraum, ab dem sie gilt |
| Abhilfe bei einem wesentlichen Verstoß vor der Kündigung | 30 Tage nach einer Mitteilung in Textform |
| Export der Account-Daten nach Vertragsende | Innerhalb von 30 Tagen, danach Löschung aus den aktiven Systemen |
| Sicherheitsvorfall bei Rediacc | Frühwarnung innerhalb von 24 Stunden und Meldung innerhalb von 72 Stunden, beides gerechnet ab Kenntnis von Rediacc, sowie Abschlussbericht innerhalb eines Monats nach der Meldung. Siehe [Reaktion auf Sicherheitsvorfälle](/de/docs/security-incident-response). |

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
