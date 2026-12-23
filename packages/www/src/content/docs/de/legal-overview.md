---
title: "Was Compliance tatsächlich verlangt"
description: "Wie die selbst gehostete Architektur von Rediacc den wichtigsten Compliance-Rahmenwerken entspricht und wo die Verantwortung beim Kunden bleibt."
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 0
language: de
sourceHash: "20643cfc17a35b36"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

Rediacc läuft auf den eigenen Maschinen des Kunden. Repository-Daten bleiben bei Forks, Backups und Deployments auf diesen Maschinen, und der Kunde ist dafür zugleich Verantwortlicher und Auftragsverarbeiter. Die Seiten in diesem Abschnitt ordnen die technischen Fähigkeiten von Rediacc bestimmten Vorschriften zu, mit Links zum offiziellen Text.

Diese Seiten beschreiben, wie die Architektur eine Anforderung unterstützt. Keine davon ist Rechtsberatung oder eine Zertifizierung. Richtlinien, Verfahren, Schulungen und Audits durch Dritte bleiben die Arbeit des Kunden.

## Rahmenwerke

| Rahmenwerk | Geltungsbereich | Seite |
|-----------|-------|------|
| DSGVO | EU-Datenschutz | [DSGVO](/de/docs/legal-gdpr) |
| SOC 2 | Trust-Services-Kriterien | [SOC 2](/de/docs/legal-soc2) |
| HIPAA | US-Gesundheitsinformationen | [HIPAA](/de/docs/legal-hipaa) |
| CCPA | Datenschutzrechte in Kalifornien | [CCPA](/de/docs/legal-ccpa) |
| ISO 27001 | Kontrollen der Informationssicherheit | [ISO 27001](/de/docs/legal-iso27001) |
| PCI DSS | Zahlungskartendaten | [PCI DSS](/de/docs/legal-pci-dss) |
| NIS2 und DORA | EU-Cybersicherheit und finanzielle Resilienz | [NIS2 und DORA](/de/docs/legal-nis2-dora) |
| Gesetze zur Datenresidenz | PIPL, LGPD, KVKK, PIPA und weitere | [Datensouveränität](/de/docs/legal-data-sovereignty) |

## Gemeinsame Grundlagen

Jede Seite zu einem Rahmenwerk verweist auf dieselben Fähigkeiten zurück.

- **Verschlüsselung im Ruhezustand.** Jedes Repository ist im Ruhezustand mit einem eigenen Schlüssel verschlüsselt. Repository-Credentials liegen in der lokalen Config des Operators.
- **Isolation.** Jedes Repository läuft in einem eigenen Docker-Daemon mit eigenem Netzwerk, sodass Container verschiedener Repositories nicht miteinander kommunizieren.
- **Lokale Forks.** `rdc repo fork` erstellt in Sekunden eine Kopie auf derselben Maschine, ohne Netzwerkübertragung.
- **Verschlüsseltes Backup.** `rdc repo push` und `rdc repo pull` bewegen verschlüsselte Volumes über SSH. Siehe [Backup-Ziele](/de/docs/backup-destinations).
- **Audit-Log.** Authentifizierung, API-Token, Config-Store-Vorgänge, Lizenzierung und CLI-Maschinenvorgänge werden festgehalten. Organisations-Admins lesen sie auf der Aktivitätsseite des Portals; ein Export wird auf Anfrage über den Support bereitgestellt.
- **Optionaler Config-Store.** Configs werden vor dem Upload auf dem Client verschlüsselt, und der Server hält nur Chiffretext. Siehe [Config Storage](/de/docs/config-storage).
- **Vorfallbeweise.** Kostenpflichtige Pläne ergänzen Netzwerk-Flow-Datensätze pro Repository, eine Untersuchungs-Zeitleiste und Vorfall-Uhren. Siehe [Reaktion auf Vorfälle](/de/docs/incident-response).

## Was nicht abgedeckt ist

Der Account-Dienst (Portal, Lizenzierung, Audit-Log, Config-Store) wird von Rediacc bei Cloudflare, einem US-Unternehmen, betrieben und verarbeitet Kontodaten wie E-Mail-Adressen von Mitgliedern und Audit-Ereignisse. Die gewählte Region entscheidet, wo diese Daten liegen: siehe [Datenregionen](/de/docs/data-regions).

## Annahme der Bedingungen

Die Seite Terms unter **/account/terms** hält fest, dass ein Mitglied die aktuellen Nutzungsbedingungen akzeptiert hat. Sie erscheint, wenn eine neue Version in Kraft tritt. Ein Konto, das bereits akzeptiert hat, sieht die akzeptierte Version mit dem Bedienelement **Continue**.

- **Accept and continue** speichert die Annahme der aktuellen Version und kehrt zur angeforderten Seite zurück.
- **Review** öffnet die veröffentlichten Nutzungsbedingungen und die Datenschutzerklärung, aus dem Update-Hinweis und von der Karte Legal in den Kontoeinstellungen. Die Karte listet außerdem jede veröffentlichte Version und das Datum der Annahme durch das Mitglied auf.

## Verwandte Themen

- [Architektur](/de/docs/architecture)
- [Repositories](/de/docs/repositories)
- [Kontosicherheit](/de/docs/account-security)
