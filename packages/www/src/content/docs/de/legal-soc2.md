---
title: "SOC-2-Konformität"
description: "Wie das Audit-Log, der Änderungs-Workflow und die Zugriffskontrollen von Rediacc Nachweise für die Trust-Services-Kriterien von SOC 2 stützen."
category: "Legal"
tags:
  - compliance
subcategory: frameworks
order: 2
language: de
sourceHash: "b4bfa4f041eeec7f"
sourceCommit: "88da4fc491a8e61b87428ab7d282378bf52d9228"
---

SOC 2 ist ein Attestierungs-Rahmenwerk des AICPA. Ein Prüfer testet, ob die Kontrollen einer Organisation gegenüber fünf Trust-Services-Kriterien wirken: Sicherheit, Verfügbarkeit, Verarbeitungsintegrität, Vertraulichkeit und Datenschutz. Referenz: [AICPA SOC 2](https://www.aicpa-cima.com/topic/audit-assurance/audit-and-assurance-greater-than-soc-2).

Rediacc besitzt keinen SOC-2-Bericht für das selbst gehostete Tooling und kann eine Organisation nicht konform machen. Es liefert technische Kontrollen und Nachweise, die ein Prüfer stichprobenartig prüfen kann.

## Zuordnung der Kriterien

| Kriterien | Rediacc-Fähigkeit |
|----------|--------------------|
| Sicherheit (CC6) | Verschlüsselung im Ruhezustand pro Repository, SSH-Schlüsselzugriff auf Maschinen, ein Docker-Daemon und ein Netzwerk pro Repository. Credentials werden in der Config des Kunden aufbewahrt. |
| Verfügbarkeit (A1) | Verschlüsselte Backups mit `rdc repo push` und `rdc repo pull` sowie Forks für das Zurückrollen. Siehe [Backup-Ziele](/de/docs/backup-destinations). |
| Verarbeitungsintegrität (PI1) | Die Rediaccfile-Hooks `up` und `down` machen Deployments wiederholbar. `rdc repo admin validate` prüft die Repository-Integrität. |
| Vertraulichkeit (C1) | Verschlüsselung und Isolation pro Repository. Der Config-Store wird auf dem Client verschlüsselt, und der Server hält nur Chiffretext. |
| Datenschutz (P1-P8) | Repository-Daten bleiben auf den Maschinen des Kunden, ausgenommen gehostete Backups, die verschlüsselt sind, und das, was [der gehostete Befehlsdienst](/de/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) und der KI-Chat lesen. Verschlüsselungs-Credentials werden in der Config des Kunden aufbewahrt. |

## Audit-Trail

Das Audit-Log hält fest:

- **Authentifizierung.** Anmeldung, Abmeldung, Passwortänderungen, Änderungen der Zwei-Faktor-Authentifizierung und Sitzungswiderruf.
- **Autorisierung.** Erstellung und Widerruf von API-Token, Rollenänderungen und Teammitgliedschaft.
- **Konfiguration.** Push und Pull im Config-Store, Mitgliederverwaltung und Zugriffsfehler.
- **Lizenzierung.** Lizenzausstellung und Abonnementänderungen.
- **Maschinenvorgänge.** Erstellen, Starten, Stoppen und Löschen von Repositories, Fork, Backup-Push und -Pull, Dateisynchronisierung und Terminalsitzungen.

Organisations-Admins filtern auf der Aktivitätsseite des Portals nach Typ und Datum und exportieren JSON für ihre eigenen Werkzeuge. Siehe [Kontosicherheit](/de/docs/account-security).

## Änderungsmanagement

Ein Fork bietet einen prüfbaren Änderungsweg ausgehend vom Produktionszustand.

1. Forken Sie das Produktions-Repository mit `rdc repo fork`.
2. Wenden Sie die Änderung auf dem Fork an und testen Sie sie.
3. Übernehmen Sie den Fork mit `rdc repo promote`.

Die Maschinenvorgänge werden im Audit-Log mit Zeitstempel und handelnder Identität festgehalten. Genehmigungs- und Prüfschritte sind der eigene Prozess der Organisation, da das Log zeigt, was getan wurde, nicht ob es genehmigt wurde.

## Zugriffskontrolle

- **Maschinen.** SSH-Schlüssel-Authentifizierung.
- **API-Token.** Berechtigungen mit Scope und optionale IP-Bindung. Token werden widerrufen, wenn ein Mitglied das Team verlässt.
- **Repositories.** Der Zugriff auf ein Repository gewährt keinen Zugriff auf ein anderes auf derselben Maschine.
- **Config-Store.** Rotierende Token und sofortiger Widerruf bei Mitgliedern. Siehe [Config Storage](/de/docs/config-storage).

## Sicherheitseinstellungen der Organisation

Inhaber und Admins legen diese Kontrollen auf der Seite Org-Sicherheit im Portal für die ganze Organisation fest. Der Compliance-Export auf dieser Seite führt jede Einstellung mit ihrem aktuellen Wert, ihrem Wert auf jeder Sicherheitsstufe und den unten genannten Kriterien auf, sodass ein Prüfer Stichproben aus dem Export mit dieser Tabelle abgleichen kann. Siehe [Organisationssicherheit](/de/docs/organization-security).

| Einstellung | Export-Schlüssel | SOC-2-Kriterien |
|---|---|---|
| Zwei-Faktor verlangen | `identity.twoFactorRequired` | CC6.1, CC6.2 |
| Frist für Zwei-Faktor (Tage) | `identity.twoFactorGraceDays` | CC6.1 |
| Leerlauf-Timeout der Sitzung (Minuten) | `session.idleMinutes` | CC6.1 |
| Sitzungsdauer (Stunden) | `session.absoluteHours` | CC6.1 |
| Maximale Laufzeit von API-Token (Tage) | `token.apiMaxDays` | CC6.1, CC6.2 |
| API-Token müssen ablaufen | `token.apiExpiryRequired` | CC6.1, CC6.2 |
| Maximale Laufzeit von Agent-Freigaben (Tage) | `token.agentGrantMaxDays` | CC6.1, CC6.3 |
| Verbundene KIs dürfen nicht um das Löschen von Originalen bitten | `token.agentDeletesForbidden` | CC6.1, CC6.3 |
| Maximale Dauer unbeaufsichtigter Zeitfenster (Stunden) | `console.unattendedMaxHours` | CC6.3, CC8.1 |
| Verpflichtende Sicherheitsmails | `notice.mandatorySecurityMails` | CC7.2 |
| Einladungsdomains | `membership.inviteDomains` | CC6.2 |
| Maximale Leerlaufsperre des Speichers (Minuten) | `config.maxIdleLockMinutes` | CC6.1 |
| Maximales Genehmigungsfenster (Minuten) | `config.approvalWindowMaxMinutes` | CC6.1, CC6.3 |
| Auf eigenes Risiko erlauben | `config.dangerousAllow` | CC6.3, CC8.1 |
| Nach Schlüsselwechsel neu einladen | `config.reinviteAfterKeyChange` | CC6.2, CC6.3 |
| Mindeststufe für Step-up | `config.stepupMinimum` | CC6.1 |
| KI-Modi deaktiviert | `console.aiModesDisabled` | CC6.3, CC8.1 |
| Gültigkeit des SSH-Passes (Tage) | `config.sshPassHorizonDays` | CC6.1, CC6.2 |
| Übernahme des Repositorys durch eine andere Organisation | `repository.takeover` | CC6.2, CC6.3 |
| Offenster erlaubter Start einer App-Kopie | `exposure.copiesStart` | CC6.1, CC6.6 |
| Jede App bei einer kritischen Lücke automatisch schließen | `exposure.autoClose` | CC6.6, CC7.3 |
| Offenster erlaubter Zustand einer App (noch nicht angeboten) | `exposure.appState` | CC6.6 |
| Passkey zum Entsperren verlangen | `config.requirePasskey` | CC6.1 |
| Separater Genehmigungsschlüssel | `config.requireSeparateApprovalKey` | CC6.1, CC6.3 |
| Teamisolierung | `config.teamIsolation` | CC6.1, CC6.3 |
| Sicherheitskontakt | `notice.securityContact` | CC7.3 |

## Verwandte Themen

- [Compliance-Übersicht](/de/docs/legal-overview)
- [Sicherheitsmodell](/de/docs/security-model)
- [Repositories](/de/docs/repositories)
