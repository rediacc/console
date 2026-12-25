---
title: SIEM-Integration
description: Rediacc-Audit-Ereignisse an Splunk, OpenSearch, Sentinel oder ein anderes OpenTelemetry-kompatibles SIEM leiten und dieselben Ereignisse im Portal lesen.
category: Guides
tags:
  - security
  - operations
subcategory: operations
order: 15
language: de
sourceHash: "5dfa78d5ae8a4ca6"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# SIEM-Integration

Jedes Ereignis auf Kontoebene (Anmeldung, Config Storage, Lizenzen) und jeder CLI-Vorgang auf Maschinenebene (`cli.repo.up`, `cli.repo.fork`, `cli.backup.push`, `cli.term.session`) wird im Audit-Log des Account-Servers gespeichert und zusätzlich als OpenTelemetry-Log-Record ausgegeben. Ein OpenTelemetry Collector, der auf den Account-Server zeigt, leitet diese Records an Splunk, OpenSearch, Microsoft Sentinel, AWS CloudWatch oder ein anderes SIEM weiter.

Die Referenz-Bereitstellung des Collectors liegt im öffentlichen Repository unter [`compose/otel-collector/`](https://github.com/rediacc/console/tree/main/compose/otel-collector).

## Attribute der Records

Die Ereignistypen bilden eine geschlossene Liste, und das Hinzufügen eines Typs braucht eine Codeänderung, die per CI abgesichert ist, sodass sich Autoren von Regeln auf das Vokabular verlassen können.

| Attribut | Bedeutung |
|---|---|
| `event.domain` | Immer `rediacc.audit`, filtern Sie darauf, um andere Logs zu ignorieren |
| `event.name` | Der Ereignistyp, etwa `cli.repo.up` |
| `event.source` | `cli`, `api`, `system` und so weiter |
| `enduser.id` | Der auslösende Benutzer |
| `organization.id`, `team.id` | Bereich von Organisation und Team |
| `audit.data.*` | Die abgeflachten Details des Vorgangs |

## Die Pipeline einrichten

1. Stellen Sie den Collector bereit:

   ```bash
   git clone https://github.com/rediacc/console
   cd console/compose/otel-collector
   docker compose up -d
   ```

   Er lauscht auf `:4318` (OTLP über HTTP) und gibt Records standardmäßig auf seiner eigenen Ausgabe aus, was nützlich ist, um die Pipeline zuerst zu prüfen.

2. Richten Sie den Account-Server mit einer Umgebungsvariable darauf und starten Sie den Server dann neu. Ein On-Premise-Server setzt sie in seiner Prozessumgebung.

   ```bash
   OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318
   ```

3. Entkommentieren Sie in `config.yaml` einen Exporter und nutzen Sie ihn in der Pipeline `logs` anstelle von `debug`, dann starten Sie den Collector neu. Die Datei enthält Beispiele für OpenSearch, Splunk HEC, AWS CloudWatch Logs und Microsoft Sentinel (über den Azure-Monitor-Exporter). Jeder [Contrib-Exporter](https://github.com/open-telemetry/opentelemetry-collector-contrib/tree/main/exporter), der Logs akzeptiert, funktioniert ebenfalls.

Sensible Schlüssel wie Passwörter, Token und Secrets werden im Collector vor dem Export geschwärzt.

## Erkennungsregeln

Die Ereignisse eignen sich für [Sigma](https://sigmahq.io)-Regeln, die `sigma-cli` für jedes SIEM in native Abfragen umwandelt. Diese Regel erfasst einen fehlgeschlagenen Repository-Fork:

```yaml
title: Failed Rediacc repo fork
detection:
  selection:
    event.domain: rediacc.audit
    event.name: cli.repo.fork
    audit.data.success: false
  condition: selection
level: medium
```

## Zuverlässigkeit

Die Ausgabe erfolgt per Fire-and-forget. Ein Ausfall des Collectors blockiert oder scheitert nie eine Rediacc-Anfrage, und jedes Ereignis bleibt weiterhin im Audit-Log. Batching und Wiederholung im Collector fangen kurze Ausfälle ab.

## Compliance

Die Audit-Pipeline ist eine Eingabe für Kontrollen zu Zugriffsprotokollierung und Überwachung wie DSGVO Art. 30, SOC 2 CC6.1 und CC7.2, PCI DSS Req 10 und NIS2 Art. 21. Vorfall-Zeitleisten, Uhren und gestufte Berichte sind eigene Funktionen ([Reaktion auf Vorfälle](/de/docs/incident-response)).

## Konsolen-Audit

**/account/console/audit** ist die Ansicht im Portal für Aktionen, die über die Web-Konsole erfolgten, für Owner und Admins. Sie beantwortet, wer was ausgeführt hat, und ist die schnellste Prüfung, bevor ein SIEM angebunden wird.

1. Lesen Sie die Records: Befehlsläufe, Speichern von Config und Richtlinie, Step-ups und Reveals, die neuesten zuerst, mit Zeit, Typ, Akteur, Ziel und Detail. Agenten- und Support-Akteure sind markiert.
2. Filtern Sie nach Ereignistyp oder Benutzer-ID des Akteurs und wählen Sie **Mehr laden** für ältere Records.
3. Prüfen Sie die Hash-Kette. Jeder Tag zeigt intakt, gebrochen oder noch nicht verdichtet, und nicht lesbare Records werden gezählt.

Eine Organisation mit einem Tarif ohne Audit sieht eine Vorschau der täglichen Record-Zahlen und einen Link zur Abonnementseite.

## Verwandte Themen

- [Überwachung](/de/docs/monitoring)
- [Forensik](/de/docs/forensics)
- [Sicherheitsmodell](/de/docs/security-model)
