---
title: Backup-Spickzettel
description: "Kurzreferenz für die rdc-Befehle zu Backup, Wiederherstellung, Aufbewahrung, Zeitplan und Migration."
category: Guides
tags:
  - cli
  - backup
subcategory: cli-tools
order: 3.1
cardGrid: true
language: de
sourceHash: "5b16280c66b92352"
sourceCommit: "bbb25e931145d48e56ff90f5c1510e65aa8847a5"
---

# Backup-Spickzettel

Befehle für Snapshots, Wiederherstellungen, Aufbewahrung, Zeitpläne und das Verschieben von Repositories zwischen Maschinen. Snapshots gehen in den Chunk-Store, der einen Account-Server und ein lizenziertes Repository braucht. Führen Sie jeden Befehl mit `--help` für alle Optionen aus. Die allgemeinen Befehle stehen im [RDC-CLI-Spickzettel](/de/docs/rdc-cheat-sheet).

## Snapshots und Wiederherstellung

| Befehl | Beschreibung |
|---------|-------------|
| `rdc backup snapshot <repo>` | Einen Snapshot hochladen: zuerst das vollständige Inventar, danach geänderte Daten |
| `rdc backup snapshot <repo> --dry-run` | Melden, was hochgeladen würde |
| `rdc backup manifests <repo> -o json` | Gespeicherte Snapshots mit Repository und Maschine auflisten |
| `rdc backup browse <repo>` | Die Dateien auflisten, die ein Repository enthält |
| `rdc backup verify <repo>` | Das Backup gegen den Chunk-Store verifizieren |
| `rdc backup usage` | Gespeicherte Bytes gegenüber dem Kontingent |
| `rdc backup restore <repo>@<machine> --as <name> --at <snapshot-id> -m <machine> --up` | Einen Snapshot unter neuem Namen wiederherstellen und starten |
| `rdc backup snapshots delete <repo> <snapshot-id>` | Einen Snapshot löschen, die nächste Garbage Collection gibt seine Daten frei |

## Aufbewahrung

| Befehl | Beschreibung |
|---------|-------------|
| `rdc backup retention <repo>` | Die für eine Repository-Abstammungslinie durchgesetzte Richtlinie anzeigen |
| `rdc backup retention preview <repo>` | Zeigen, was die nächste Bereinigung löschen würde |
| `rdc backup retention set <repo> --keep-daily 7` | Eine Richtlinie festlegen, `--stream <id>` begrenzt sie auf einen Stream |
| `rdc backup retention clear <repo>` | Die Richtlinie entfernen, sodass jeder Snapshot behalten wird |

## Strategien und Zeitpläne

Eine Strategie bindet ein Ziel, einen Zeitplan und einen Modus. `backup schedule` stellt gebundene Strategien als Timer auf einer Maschine bereit.

| Befehl | Beschreibung |
|---------|-------------|
| `rdc backup strategy set <name> --destination <name> --cron <expr> --mode <mode> --enable` | Eine Strategie anlegen oder aktualisieren |
| `rdc backup strategy list`, `show <name>`, `remove <name>` | Strategien prüfen oder löschen |
| `rdc backup schedule -m <machine>` | Strategien bereitstellen, `--dry-run` zeigt die Timer vorab |
| `rdc backup run [<name>] -m <machine>` | Strategien jetzt ausführen |
| `rdc backup status [<name>] -m <machine>` | Timer-Zustand, jüngste Ergebnisse und Repositories, deren Backup stehengeblieben ist |
| `rdc backup cancel [<name>] -m <machine>` | Laufende Backups abbrechen |

## Repositories zwischen Maschinen verschieben

| Befehl | Beschreibung |
|---------|-------------|
| `rdc repo push <repo> --to <machine>` | Als Backup-Artefakt auf eine andere Maschine kopieren |
| `rdc repo pull <repo>@<machine> --from <machine>` | Von einer anderen Maschine holen, `--up` startet es |
| `rdc repo migrate <repo> --to <machine>` | Ein Repository verschieben und DNS aktualisieren |
| `--checkpoint` | Wird in dieser Version nicht akzeptiert. Die App startet von ihrem Datenträger aus |
| `--provision <provider>` | Das Ziel bei einem Cloud-Anbieter anlegen |
| `--bwlimit <limit>` | Die Übertragungsbandbreite begrenzen, etwa `10M` |
| `--skip-dns` | Bei Migrate: DNS unverändert lassen |

Eine gepushte Kopie ist ein Backup-Artefakt. Starten Sie sie mit `rdc backup restore`.

## Verwandte Themen

- [Backup & Wiederherstellung](/de/docs/backup-restore)
- [Backup-Ziele](/de/docs/backup-destinations)
- [RDC-CLI-Spickzettel](/de/docs/rdc-cheat-sheet)
