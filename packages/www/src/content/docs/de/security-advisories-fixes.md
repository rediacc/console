---
title: "Sicherheitshinweise: Prüfungen und Lösungen"
description: "Die Exposure-Prüfung und die Lösungsstrategien, die der Agent für ein betroffenes Repository anbietet, was jede mit den Daten macht und die Fragen vor einem Probe-Fork."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15.1
language: de
sourceHash: "3d13867263b71051"
sourceCommit: "fbaba986ab16064d5a009ec985e70b8ca47ba65d"
---

# Sicherheitshinweise: Prüfungen und Lösungen

Die Exposure-Prüfung sagt, ob ein Repository betroffen ist. Die Strategien unten sind die für ein betroffenes Repository definierten Lösungen, jeweils mit angegebenem Datenverlust. Die Fragekarte, die sie im Agenten anbietet, und die Freigabe einer Lösung durch einen Team-Admin ([Sicherheitshinweise](/de/docs/security-advisories#approvals)) sind geplant und noch nicht angebunden: Heute wird eine Strategie mit den `rdc`-Befehlen ausgeführt, die sie nennt.

## Exposure-Prüfung

```bash
rdc advisory check RDC-2026-0001 my-app@server-1
```

Die Prüfung führt die Sonde des Hinweises gegen Container aus, ohne Modellaufruf. Eine Sonde liest eine Version, einen Umgebungswert, eine Konfigurationsübereinstimmung oder die Exposition eines Containers, nur mit Binärdateien auf der Allowlist, und ihre Signatur wird zuvor verifiziert. Jeder Container erhält ein Urteil.

| Urteil | Bedeutung |
|---|---|
| Exposed | Betroffen und erreichbar |
| Vulnerable, unreachable | Betroffen, aber nicht erreichbar |
| Unaffected | Nicht betroffen |
| Unknown | Konnte nicht gelesen werden, wird nie als sicher behandelt |

Der Befehl endet mit `1`, wenn ein Repository nicht gelesen werden konnte.

## Strategien

| Strategie | Was geschieht | Datenverlust |
|---|---|---|
| Auf einem Fork proben, dann an Ort und Stelle anwenden | Die Lösung läuft zuerst auf einem Fork, dann nach einem Snapshot auf dem Repository. Empfohlen | Keiner bei Erfolg. Ein Rollback verliert spätere Schreibvorgänge |
| An Ort und Stelle mit Snapshot | Snapshot, anwenden, verifizieren. Für Patch-Level-Updates | Ein Rollback verliert spätere Schreibvorgänge |
| Auf einem Fork beheben, dann promoten | Der Fork wird promotet, und die alten Daten bleiben als Backup-Fork erhalten | Schreibvorgänge zwischen dem Fork und dem Promote |
| Promoten mit Schreibstopp | Schreibvorgänge werden eingefroren, ein letzter Fork wird behoben und promotet, dann laufen Schreibvorgänge weiter | Keiner. Die Ausfallzeit entspricht dem Stopp |
| Promoten mit Nachholen | Änderungen seit dem Fork werden vor dem Promote zusammengeführt | Möglich, weil das Zusammenführen auf Dateien arbeitet. Nicht für Repositories mit Datenbank-Volumes; bisher erzwingt das nichts |
| Blue-Green per Routenwechsel | Der Datenverkehr wechselt auf den behobenen Fork und kann sofort zurückwechseln | Schreibvorgänge, die der Fork nicht sah |
| Canary | Ein gewichteter Anteil des Datenverkehrs geht zuerst an das behobene Image. Nur Cluster-Repositories | Keiner |
| Erst Backup | Sichern, an Ort und Stelle anwenden, bei Fehlschlag wiederherstellen | Eine Wiederherstellung verliert spätere Schreibvorgänge |
| Ohne Upgrade entschärfen | Eine Konfigurationsänderung beseitigt den Auslöser | Verfügbarkeit, nicht Daten |
| Überspringen, zurückstellen oder Risiko akzeptieren | Der Zustand des Falls ändert sich mit einer Begründung | Keiner |

## Vor einem Probe-Fork

Geplant: Der Agent wird vor einem Probe-Fork zwei Fragen stellen, die engste Wahl empfehlen und seinen Lösungs-Prompt im Chat schreibgeschützt als „Prompt from Rediacc, revision N“ anzeigen. Bis dahin werden beide von Hand gesetzt:

1. **Netzwerk-Egress** des Forks: Ein neuer Fork erhält `registry`, der Fork selbst erreicht also nichts außerhalb, und nur sein Docker-Daemon lädt Images. Der Fork selbst kann weiterhin Namen über die Nameserver seiner Maschine auflösen; `none` beendet auch das. `rdc repo policy set <fork> --egress` setzt `none`, `registry`, `open` oder eine Host-Liste (der Fork erreicht die gelisteten Hosts), siehe [Egress eines Forks](/de/docs/repositories-limits#fork-egress).
2. **Daten-Mount**: `rdc repo fork --read-only` führt die Container des Forks auf einer schreibgeschützten Sicht seiner Daten aus.

## Auswählen

- Bevorzugen Sie die Probe, wenn das Repository Daten enthält, die sich nicht neu aufbauen lassen.
- Nutzen Sie einen Schreibstopp, wenn kein Schreibvorgang verloren gehen darf und eine kurze Ausfallzeit akzeptabel ist.
- Nutzen Sie die Entschärfung, wenn es noch keine behobene Version gibt.

## Verwandte Themen

- [Sicherheitshinweise](/de/docs/security-advisories)
- [Forks](/de/docs/repositories)
- [Backup und Wiederherstellung](/de/docs/backup-restore)
