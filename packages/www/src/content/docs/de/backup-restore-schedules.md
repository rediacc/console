---
title: "Geplante Backups"
description: "Benannte Backup-Strategien definieren, an Maschinen binden, als Zeitpläne auf der Maschine bereitstellen und Backups ausführen, prüfen oder abbrechen."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.7
language: de
sourceHash: "9abc81b10c621981"
sourceCommit: "b6bcdfd60d408f1e1fdb52e1d606f054f5ae3bb3"
---

# Geplante Backups

Eine Strategie ist ein benannter Zeitplan mit Backup-Modus, optionalem Bandbreitenlimit, Repository-Filtern und einer Aufbewahrungsrichtlinie. Strategien werden an Maschinen gebunden, und ein Deployment macht aus den gebundenen geplante Timer auf der Maschine.

Ein verbreitetes Setup ist eine stündliche Hot-Strategie für jedes Repository plus eine wöchentliche Cold-Strategie für Repositories, die [anwendungskonsistente Snapshots](/de/docs/backup-restore-cold) brauchen. Gemeinsame Zellen werden einmal gespeichert.

## Eine Strategie definieren

```bash
rdc backup strategy set hourly-hot --destination hosted --cron "0 * * * *" --mode hot --bwlimit 20M --enable
rdc backup strategy set weekly-cold --destination hosted --cron "15 3 * * 0" --mode cold --include shop,mail --enable
```

| Option | Wirkung |
|--------|--------|
| `--destination <name>` | Eine Bezeichnung für das Ziel. Mit `--target <storeId>` wählen Sie einen Store, siehe [Backup-Ziele](/de/docs/backup-destinations) |
| `--cron <expression>` | Zeitplan, etwa `"0 2 * * *"` |
| `--mode <hot\|cold>` | Backup-Modus |
| `--bwlimit`, `--read-bwlimit`, `--cpu-limit` | Limits für Upload, Lesen von der Platte und CPU. `none` löscht die letzten beiden |
| `--include <repos>`, `--exclude <repos>` | Filter, durch Kommas getrennt. Das Setzen des einen löscht den anderen, und `none` löscht einen Filter |
| `--retention <spec>` | Zum Beispiel `last=7,daily=7,weekly=4,monthly=6`. `none` entfernt sie |
| `--rpo`, `--repo-rpo`, `--repo-cell-size` | Siehe [Backups der kritischen Stufe](/de/docs/backup-restore-critical) |
| `--enable`, `--disable` | Die Strategie ein- oder ausschalten |

Ohne `--include` deckt eine Strategie jedes Repository des Datastores ab. Ein bloßer Name deckt das Repository und seine Forks ab, `name:tag` einen Fork. Unbekannte Namen werden beim Speichern der Strategie abgelehnt.

Mit `rdc backup strategy list` und `rdc backup strategy show <name>` listen und prüfen Sie. Mit `rdc backup strategy remove <name>` entfernen Sie, mit `--unbind` zusätzlich von jeder Maschine, oder mit `--destination <name>` nur ein Ziel.

## Binden und bereitstellen

Eine Strategie, die an keine Maschine gebunden ist, wird nie bereitgestellt. Das Binden ändert nur die lokale Config, die Maschine bleibt also bis zu einem Deployment unberührt.

1. Binden: `rdc backup strategy bind hourly-hot --machine server-1`. Rückgängig mit `unbind`.
2. Vorschau: `rdc backup schedule -m server-1 --dry-run`. Sie listet jede Strategie als `created`, `updated`, `unchanged` oder `removed` auf.
3. Bereitstellen: `rdc backup schedule -m server-1`. Wiederholen Sie es nach jeder Änderung an einer Strategie oder Bindung. Wurde die letzte Strategie deaktiviert oder ihre Bindung gelöst, entfernt dieser Befehl die Timer von der Maschine. Bis dahin laufen sie weiter. Der Befehl fragt vorher nach, denn damit endet jedes geplante Backup auf dieser Maschine, und Timer einer anderen Config können genauso aussehen. Ein Skript bestätigt dies mit `--adopt-origin`.

Das Deployment berührt nur Zeitpläne, deren Inhalt sich geändert hat, eine Wiederholung bewirkt also nichts. Läuft ein Backup für eine Strategie, die sich ändern soll, hält das Deployment mit einem Hinweis an, es abzubrechen oder `--force` zu übergeben, was die Änderung beim nächsten Tick anwendet, ohne den Lauf zu beenden. `--reset-failed` löscht nach einem erfolgreichen Deployment die Aufzeichnung früherer fehlgeschlagener Läufe auf der Maschine und ist standardmäßig aus, damit frühere Fehler für die Alarmierung sichtbar bleiben.

## Ausführen, prüfen und abbrechen

```bash
rdc backup run weekly-cold -m server-1
rdc backup status -m server-1
rdc backup cancel weekly-cold -m server-1
```

`run` startet ein Backup sofort, auch wenn keine Timer bereitgestellt sind. `status` zeigt Timer, jüngste Ergebnisse und eine Zeile pro Ziel und nennt jedes Repository, dessen eigenes Backup stehengeblieben ist. Ohne Strategienamen wirkt der Befehl auf alle.

## Große Repositories aus häufigen Strategien heraushalten

Ein großes, vollständig neu erzeugbares Repository oder eines, dessen Backup länger als das Intervall dauern würde, gehört über `--include` in eine wöchentliche Strategie, denn ein Überlauf verwirft jede Timer-Auslösung während seiner Dauer ([Cold-Snapshots](/de/docs/backup-restore-cold)). Oft genügt es, nur die Rohquellen zu sichern.

## Pool-Speicher und Unterbrechungen

Jeder Lauf arbeitet von einem kurzlebigen Snapshot des Datastores aus, sodass die Daten konsistent sind, während Repositories weiterschreiben. Bis der Lauf endet, hält dieser Snapshot gemeinsame Blöcke fest, daher geben Löschungen und [Trims](/de/docs/repositories-storage#reclaim-space-with-trim) weniger Platz frei. Der [Speicher-Zustandsbericht](/de/docs/monitoring#storage-health) zeigt, wie viel festgehalten wird. Ein Stopp oder Neustart bricht die Übertragung ab, und der nächste Lauf macht mit den bereits gespeicherten Zellen weiter.

## Verwandte Themen

- [Backup & Wiederherstellung](/de/docs/backup-restore)
- [Backup-Ziele](/de/docs/backup-destinations)
- [Aufbewahrung und Speicher](/de/docs/backup-restore-retention)
