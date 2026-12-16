---
title: "Backup-Snapshots"
description: "Wie Snapshots in Chunk-Storage funktionieren, was sie das Kontingent kosten und was sie nicht versprechen."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.1
language: de
sourceHash: "5855f1495a5b6d85"
sourceCommit: "e74547261db50cfecb370f1611f0eb33b10900e4"
---

# Backup-Snapshots

Ein Snapshot schneidet das Repository-Image in Zellen fester Größe. Jede Zelle ist entweder ein Loch, das heißt, dort wurde nie etwas geschrieben, oder sie wird unter einem Schlüssel gespeichert, der der SHA-256 ihres Chiffretexts ist. Daraus folgen die Eigenschaften unten.

## Eigenschaften

- **Nur Änderungen kosten etwas.** Der erste Lauf lädt jede beschriebene Zelle hoch. Spätere Läufe lesen nur die geänderten Bereiche und laden Zellen hoch, die der Store nicht hält.
- **Identische Daten werden einmal gespeichert.** Snapshots, die eine Zelle teilen, teilen das Objekt, ebenso ein Repository und seine [Forks](/de/docs/tutorial-forking).
- **Wiederherstellungen werden mit dem Alter nicht langsamer.** Ein Snapshot wird zu einer vollständigen Zellliste aufgelöst, die direkt abgerufen wird. Löcher bleiben Löcher, ein dünn besetztes Image wird also dünn besetzt wiederhergestellt.
- **Jeder Snapshot steht für sich.** Es muss kein Vollbackup aufbewahrt werden, und kein defektes Inkrement macht spätere ungültig.
- **Verifizierung heißt erneutes Hashen.** Siehe [Verifizieren und reparieren](/de/docs/backup-restore-verify).
- **Ein unterbrochener Lauf setzt fort.** Zellen, die bereits angekommen sind, werden nicht erneut gesendet.

## Befehle

```bash
rdc backup snapshot my-app
rdc backup snapshot my-app --dry-run
rdc backup snapshot my-app --cold
rdc backup snapshot my-app --reseed
```

| Option | Wirkung |
|--------|--------|
| `--dry-run` | Nur planen. Braucht weiterhin die Lizenz und einen Account-Server |
| `--cold` | Container rund um das Einfrieren stoppen. Siehe [Cold-Snapshots](/de/docs/backup-restore-cold). Nicht mit `--dry-run` kombinierbar |
| `--reseed` | Dem lokalen Anker misstrauen und das vollständige Inventar hochladen. Belastet das Kontingent erneut |
| `--accept-identity-change` | Das Image nach einer Änderung der LUKS-Identität oder einer Verkleinerung als neue Basis übernehmen. Ein geplanter Lauf trägt es nie |
| `--bwlimit <rate>` | Upload-Limit, standardmäßig unbegrenzt |
| `--read-bwlimit <rate>` | Limit für das Lesen des Images von der Platte (Standard `50M`, `0` = unbegrenzt) |
| `--parallelism <n>` | Gleichzeitig hochgeladene Chunks (Standard 4) |
| `--hash-parallelism <n>` | Hash-Worker (Standard 1, `0` = einer pro CPU, bis zu 16) |
| `--cpu-limit <percent>` | CPU-Obergrenze, 1-100 (Standard 50) |

## Kosten

Das Kontingent zählt die physisch eindeutig gespeicherten Bytes nach der Deduplizierung, dreißig Snapshots eines sich langsam ändernden Repositorys kosten also fast so viel wie einer. `rdc backup usage` zeigt die gespeicherten Bytes gegenüber dem Kontingent. Die Kontingente der Pläne stehen auf der [Preisseite](/de/pricing). Eine Maschine mit einer kostenlosen Lizenz hat kein gehostetes Backup, und die Backup-Befehle lehnen sie mit einem Upgrade-Hinweis ab.

## Was ein Snapshot nicht verspricht

- **Ein Repository nach dem anderen.** Zwei voneinander abhängige Repositories werden nicht als abgestimmtes Paar erfasst.
- **Keine kontinuierliche Replikation.** Schreibvorgänge seit dem letzten Snapshot können verloren gehen.
- **Kein zertifiziertes WORM.** Zellen werden nur mit Erstellen-Recht geschrieben, der Grant einer Maschine kann nicht löschen, und das Löschen geschieht serverseitig nach der Aufbewahrung. Das hindert eine kompromittierte Maschine daran, ihre Backups zu zerstören, ist aber keine Compliance-Zertifizierung.

## Verwandte Themen

- [Backup & Wiederherstellung](/de/docs/backup-restore)
- [Backup-Ziele](/de/docs/backup-destinations)
- [Aufbewahrung und Speicher](/de/docs/backup-restore-retention)
