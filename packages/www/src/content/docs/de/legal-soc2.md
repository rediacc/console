---
title: "SOC-2-Konformität"
description: "Wie das Audit-Log, der Änderungs-Workflow und die Zugriffskontrollen von Rediacc Nachweise für die Trust-Services-Kriterien von SOC 2 stützen."
category: "Legal"
tags:
  - compliance
subcategory: frameworks
order: 2
language: de
sourceHash: "4bcfe05f407bf004"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

SOC 2 ist ein Attestierungs-Rahmenwerk des AICPA. Ein Prüfer testet, ob die Kontrollen einer Organisation gegenüber fünf Trust-Services-Kriterien wirken: Sicherheit, Verfügbarkeit, Verarbeitungsintegrität, Vertraulichkeit und Datenschutz. Referenz: [AICPA SOC 2](https://www.aicpa-cima.com/topic/audit-assurance/audit-and-assurance-greater-than-soc-2).

Rediacc besitzt keinen SOC-2-Bericht für das selbst gehostete Tooling und kann eine Organisation nicht konform machen. Es liefert technische Kontrollen und Nachweise, die ein Prüfer stichprobenartig prüfen kann.

## Zuordnung der Kriterien

| Kriterien | Rediacc-Fähigkeit |
|----------|--------------------|
| Sicherheit (CC6) | Verschlüsselung im Ruhezustand pro Repository, SSH-Schlüsselzugriff auf Maschinen, ein Docker-Daemon und ein Netzwerk pro Repository. Credentials bleiben in der lokalen Config des Operators. |
| Verfügbarkeit (A1) | Verschlüsselte Backups mit `rdc repo push` und `rdc repo pull` sowie Forks für das Zurückrollen. Siehe [Backup-Ziele](/de/docs/backup-destinations). |
| Verarbeitungsintegrität (PI1) | Die Rediaccfile-Hooks `up` und `down` machen Deployments wiederholbar. `rdc repo admin validate` prüft die Repository-Integrität. |
| Vertraulichkeit (C1) | Verschlüsselung und Isolation pro Repository. Der Config-Store wird auf dem Client verschlüsselt, und der Server hält nur Chiffretext. |
| Datenschutz (P1-P8) | Repository-Daten bleiben auf den Maschinen des Kunden. Verschlüsselungs-Credentials bleiben beim Kunden. |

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

## Verwandte Themen

- [Compliance-Übersicht](/de/docs/legal-overview)
- [Sicherheitsmodell](/de/docs/security-model)
- [Repositories](/de/docs/repositories)
