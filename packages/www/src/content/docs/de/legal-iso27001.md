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
sourceHash: "b908cd695dff320c"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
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

## Verwandte Themen

- [Compliance-Übersicht](/de/docs/legal-overview)
- [Architektur](/de/docs/architecture)
- [Repositories](/de/docs/repositories)
