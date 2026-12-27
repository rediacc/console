---
title: "ISO-27001-Konformität"
description: "Wie Rediacc den Kontrollen aus Anhang A von ISO 27001 für Asset-Management, Kryptografie, Backup, Protokollierung und Netzwerksicherheit entspricht."
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 5
language: de
sourceHash: "086627cc925428f5"
sourceCommit: "88da4fc491a8e61b87428ab7d282378bf52d9228"
---

ISO/IEC 27001:2022 ist der internationale Standard für Informationssicherheits-Managementsysteme (ISMS). Referenz: [ISO/IEC 27001:2022](https://www.iso.org/standard/27001).

Rediacc ist eine Komponente der technischen Kontrollen in einem ISMS. Es deckt nicht jede Kontrolle ab und zertifiziert keine Organisation. Die Tabelle ordnet die Kontrollen zu, die es unterstützt.

## Zuordnung zu Anhang A

Die Ausgabe 2022 gliedert Anhang A in organisatorische, personenbezogene, physische und technologische Kontrollen. Die Bezeichnungen unten nennen das Thema der Kontrolle.

| Thema der Kontrolle | Rediacc-Fähigkeit |
|---------------|--------------------|
| Asset-Inventar | Jedes Repository hat eine eindeutige GUID. `rdc machine status <machine> --repositories` listet die Repositories einer Maschine auf. |
| Kryptografie | Jedes Repository ist im Ruhezustand mit einem eigenen Schlüssel verschlüsselt. Remote-Vorgänge laufen über SSH. Der Config-Store wird auf dem Client verschlüsselt. |
| Zugriffskontrolle | SSH-Schlüssel, API-Token mit IP-Bindung und Team-Scope, optionale Zwei-Faktor-Authentifizierung. |
| Backup | `rdc repo push` und `rdc repo pull` an verschlüsselte Ziele. `rdc repo admin validate` prüft die Integrität. Siehe [Backup-Ziele](/de/docs/backup-destinations). |
| Protokollierung und Überwachung | Das Audit-Log hält Authentifizierung, API-Token, Config-Store, Lizenzierung und Maschinenvorgänge fest. `rdc machine status` zeigt den Zustand der Maschine. |
| Netzwerksicherheit | Ein Docker-Daemon und ein Netzwerk pro Repository, sodass Repositories nicht miteinander kommunizieren. |
| Sichere Entwicklung | Forks liefern Testumgebungen mit Produktionsparität. Ein Fork enthält weiterhin Produktionsdaten, sofern er nicht bereinigt wird. |

## Asset-Management

Jedes Repository ist ein eigenständiges Asset:

- Es hat eine GUID, die bei der Erstellung vergeben wird.
- `rdc machine status <machine> --repositories` zeigt die Repositories pro Maschine.
- Fork-Beziehungen halten fest, woher eine geklonte Umgebung stammt.

## Änderungsmanagement

Der Fork-Workflow passt zu einem Änderungsprozess:

1. **Forken.** `rdc repo fork` kopiert das Produktions-Repository.
2. **Testen.** Wenden Sie die Änderung auf dem Fork an und validieren Sie sie.
3. **Übernehmen.** `rdc repo promote` tauscht den Fork in die Produktion ein.
4. **Auditieren.** Das Audit-Log hält jeden Vorgang mit Zeitstempel und handelnder Identität fest.

Das Audit-Log zeigt, was getan wurde, nicht ob die Änderung genehmigt wurde. Die Genehmigung bleibt im eigenen Prozess der Organisation.

## Überwachung

- Der Export des Audit-Logs unterstützt regelmäßige Sicherheitsprüfungen.
- `rdc machine status <machine> --system` zeigt den Zustand der Maschine.
- `rdc repo admin validate` prüft die Repository-Integrität nach einem unerwarteten Herunterfahren oder einem Backup.

## Sicherheitseinstellungen der Organisation

Inhaber und Admins legen diese Kontrollen auf der Seite Org-Sicherheit im Portal für die ganze Organisation fest. Der Compliance-Export auf dieser Seite führt jede Einstellung mit ihrem aktuellen Wert, ihrem Wert auf jeder Sicherheitsstufe und den unten genannten Annex-A-Kontrollen auf, sodass ein Prüfer Stichproben aus dem Export mit dieser Tabelle abgleichen kann. Siehe [Organisationssicherheit](/de/docs/organization-security).

| Einstellung | Export-Schlüssel | Annex-A-Kontrollen |
|---|---|---|
| Zwei-Faktor verlangen | `identity.twoFactorRequired` | A.5.17, A.8.5 |
| Frist für Zwei-Faktor (Tage) | `identity.twoFactorGraceDays` | A.8.5 |
| Leerlauf-Timeout der Sitzung (Minuten) | `session.idleMinutes` | A.8.5 |
| Sitzungsdauer (Stunden) | `session.absoluteHours` | A.8.5 |
| Maximale Laufzeit von API-Token (Tage) | `token.apiMaxDays` | A.5.17, A.8.5 |
| API-Token müssen ablaufen | `token.apiExpiryRequired` | A.5.18 |
| Maximale Laufzeit von Agent-Freigaben (Tage) | `token.agentGrantMaxDays` | A.5.18, A.8.2 |
| Verbundene KIs dürfen nicht um das Löschen von Originalen bitten | `token.agentDeletesForbidden` | A.5.18, A.8.2 |
| Maximale Dauer unbeaufsichtigter Zeitfenster (Stunden) | `console.unattendedMaxHours` | A.8.2 |
| Verpflichtende Sicherheitsmails | `notice.mandatorySecurityMails` | A.8.15 |
| Einladungsdomains | `membership.inviteDomains` | A.5.16 |
| Maximale Leerlaufsperre des Speichers (Minuten) | `config.maxIdleLockMinutes` | A.8.5 |
| Maximales Genehmigungsfenster (Minuten) | `config.approvalWindowMaxMinutes` | A.8.2, A.8.5 |
| Auf eigenes Risiko erlauben | `config.dangerousAllow` | A.8.2 |
| Nach Schlüsselwechsel neu einladen | `config.reinviteAfterKeyChange` | A.5.18 |
| Mindeststufe für Step-up | `config.stepupMinimum` | A.5.17, A.8.5 |
| KI-Modi deaktiviert | `console.aiModesDisabled` | A.8.2 |
| Gültigkeit des SSH-Passes (Tage) | `config.sshPassHorizonDays` | A.5.18, A.8.5 |
| Übernahme des Repositorys durch eine andere Organisation | `repository.takeover` | A.5.15, A.5.18 |
| Offenster erlaubter Start einer App-Kopie | `exposure.copiesStart` | A.5.15 |
| Jede App bei einer kritischen Lücke automatisch schließen | `exposure.autoClose` | A.8.16 |
| Offenster erlaubter Zustand einer App (noch nicht angeboten) | `exposure.appState` | A.5.15 |
| Passkey zum Entsperren verlangen | `config.requirePasskey` | A.8.5 |
| Separater Genehmigungsschlüssel | `config.requireSeparateApprovalKey` | A.8.2 |
| Teamisolierung | `config.teamIsolation` | A.5.15 |
| Sicherheitskontakt | `notice.securityContact` | A.5.24 |

## Verwandte Themen

- [Compliance-Übersicht](/de/docs/legal-overview)
- [Architektur](/de/docs/architecture)
- [Repositories](/de/docs/repositories)
