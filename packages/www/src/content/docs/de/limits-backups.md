---
title: Backup-Limits und Kontingent
description: Limits für Parallelität, Aufbewahrung und Speicherkontingent bei Rediacc-Backups.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.2
language: de
sourceHash: "3e97bdee827dc681"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Backup-Limits und Kontingent

Backups werden durch Regeln zur Parallelität, durch die Aufbewahrungsrichtlinie und durch ein Speicherkontingent pro Abonnement begrenzt.

## Limits

| Limit | Wert |
|---|---|
| Snapshots pro Repository | Keine Grenze außer dem Speicherkontingent. Jeder Snapshot lässt sich unabhängig wiederherstellen |
| Gleichzeitige Snapshots eines Repositorys | 1. Ein zweiter Lauf wird übersprungen, nicht eingereiht. Führen Sie ihn danach erneut aus |
| Gleichzeitige Cold-Snapshots | 1 pro Datastore. Ein zweites `renet backup snapshot --cold` wird sofort abgelehnt und stoppt nichts |
| Backup-Häufigkeit | Kein Mindestintervall. Begrenzen Sie die Upload-Geschwindigkeit mit `rdc backup strategy set <name> --bwlimit "6M"` |
| Backup zwischen Maschinen | Unterstützt. Das Ziel braucht genug Datastore-Platz |

## Aufbewahrung

Legen Sie die Aufbewahrung mit `rdc backup retention set` und den Flags `--keep-last`, `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly` oder `--keep-within` fest. Die Aufbewahrung wird serverseitig durchgesetzt. Eine Richtlinie sehen Sie vorab mit `rdc backup retention preview`. `rdc backup retention clear` entfernt die Richtlinie, und jeder Snapshot wird dann behalten. Jeder Plan hat für diese Werte eine eigene Obergrenze.

## Speicherkontingent

Snapshots gehen in gehostetes Chunk-Storage, gemessen pro Abonnement in **physisch eindeutig gespeicherten Bytes**: dem, was nach der Deduplizierung gehalten wird. Snapshots, die Daten teilen, und Repositories in einer Fork-Familie zählen diese Daten einmal. Das Kontingent pro Plan steht auf der [Preisseite](/de/pricing). Ein Abonnement kann eine eigene Überschreibung tragen, prüfen Sie also den tatsächlichen Wert:

```bash
rdc backup usage
```

Registrierte (kostenlose) Konten haben keinen gehosteten Speicher und sichern in ihren eigenen S3-Store.

Das Kontingent wird geprüft, bevor Daten bewegt werden. Ein Snapshot, der es überschreiten würde, wird abgelehnt, wenn die Maschine den Upload anfordert. Genau auf das Kontingent zu kommen ist erlaubt, ein Byte darüber wird abgelehnt. Noch laufende Uploads zählen als verbraucht. Das Überschreiten des Kontingents löscht nie etwas: Neue Uploads stoppen, und vorhandene Snapshots bleiben.

## Wenn ein Abonnement ausläuft

Der Backup-Speicher wird schreibgeschützt. Vorhandene Snapshots bleiben lesbar, und neue werden nicht hochgeladen. Die Daten werden **60 Tage** nach dem Auslaufen aufbewahrt und dann in einem Durchgang entfernt. Eine offene Erstattung bei der Organisation hält den Durchgang an.

Maschine-zu-Maschine-Kopien mit `rdc repo push` nutzen dieses Kontingent nicht. Sie landen im Ziel-Datastore und sind durch dessen freien Platz begrenzt.

## Verwandte Themen

- [Backup-Ziele](/de/docs/backup-destinations)
- [Backup & Wiederherstellung](/de/docs/backup-restore)
- [Limits & Kontingente](/de/docs/limits)
