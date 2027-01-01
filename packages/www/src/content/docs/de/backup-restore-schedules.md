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
sourceHash: "936f111711ac67ed"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Geplante Backups

Eine Strategie ist ein benannter Zeitplan mit Backup-Modus, optionalem Bandbreitenlimit, Repository-Filtern und einer Aufbewahrungsrichtlinie. Strategien werden an Maschinen gebunden, und ein Deployment macht aus den gebundenen geplante Timer auf der Maschine.

Ein verbreitetes Setup ist eine stündliche Hot-Strategie für jedes Original-Repository plus eine wöchentliche Cold-Strategie für Repositories, die [anwendungskonsistente Snapshots](/de/docs/backup-restore-cold) brauchen. Gemeinsame Zellen werden einmal gespeichert.

## Eine Strategie definieren

```bash
rdc backup strategy set hourly-hot --destination hosted --cron "0 * * * *" --mode hot --bwlimit 20M --enable
rdc backup strategy set weekly-cold --destination hosted --cron "15 3 * * 0" --mode cold --include orders,mail --enable
```

| Option | Wirkung |
|--------|--------|
| `--destination <name>` | Eine Bezeichnung für das Ziel. Mit `--target <storeId>` wählen Sie einen Store, siehe [Backup-Ziele](/de/docs/backup-destinations) |
| `--cron <expression>` | Zeitplan, etwa `"0 2 * * *"` |
| `--mode <hot\|cold>` | Backup-Modus |
| `--bwlimit`, `--read-bwlimit`, `--cpu-limit` | Limits für Upload, Lesen von der Platte und CPU. `none` löscht die letzten beiden |
| `--include <repos>`, `--exclude <repos>` | Filter, durch Kommas getrennt. Das Setzen des einen löscht den anderen, und `none` löscht einen Filter |
| `--include-forks`, `--no-include-forks` | Auch die Forks jedes Repositorys sichern, das die Strategie abdeckt. Standardmäßig aus |
| `--retention <spec>` | Zum Beispiel `last=7,daily=7,weekly=4,monthly=6`. `none` entfernt sie. Welche Apps sie erreicht, steht unter [Eine Richtlinie festlegen](/de/docs/backup-restore-retention#declare-a-policy) |
| `--rpo`, `--repo-rpo`, `--repo-cell-size` | Siehe [Backups der kritischen Stufe](/de/docs/backup-restore-critical) |
| `--enable`, `--disable` | Die Strategie ein- oder ausschalten |

Unbekannte Namen werden beim Speichern der Strategie abgelehnt.

Mit `rdc backup strategy list` und `rdc backup strategy show <name>` listen und prüfen Sie. Mit `rdc backup strategy remove <name>` entfernen Sie, mit `--unbind` zusätzlich von jeder Maschine, oder mit `--destination <name>` nur ein Ziel.

## Originale und Forks

Eine Strategie sichert Originale. Ein Fork ist eine Kopie zum Arbeiten, sein Backup ist daher optional. Ohne `--include` deckt eine Strategie alles auf dem Datastore ab, außer den in der Config erfassten Forks. Ein Repository, das die Config nicht kennt, bleibt abgedeckt.

| Zu sichern | Verwenden Sie |
|------------|-----|
| Ein Original | `--include orders` |
| Ein Fork | `--include orders:test` |
| Ein Original und seine Forks | `--include 'orders:*'` |
| Alle Forks | `--include-forks` |

`--include` beschränkt eine Strategie auf die darin aufgeführten Namen. Um einer Strategie, die alles abdeckt, einen Fork hinzuzufügen, geben Sie dem Fork mit `--repo-rpo orders:test=24h` ein Ziel oder verwenden Sie eine zweite Strategie. `--exclude orders` schließt das Original aus, und `--exclude 'orders:*'` auch seine Forks.

Das Erstellen, Löschen oder Promoten eines Forks mit rdc auf einem Computer aktualisiert den bereitgestellten Zeitplan. Er bleibt unverändert, wenn der Befehl über den gehosteten Dienst lief, wenn gerade ein Backup läuft oder wenn die Timer keinen Account-Server nennen. rdc weist dann darauf hin, und `rdc backup schedule -m server-1` aktualisiert ihn. Nach einem Promote behält das Original seine Backups, jetzt mit den promoteten Daten.

Wird das Original gelöscht oder ein Fork in der Config umbenannt, kann der Fork zu einem Original werden, das die Timer weiterhin auslassen. `rdc backup status` nennt eine solche App und endet mit 1.

Ein mit rdc 4.0.1 bereitgestellter Zeitplan sichert auch Forks. Führen Sie nach dem Update einmal `rdc backup schedule -m server-1` aus, mit der Config, die ihn bereitgestellt hat. Der Lauf gibt zuerst die Originale aus, die bleiben, und die Forks, die ausgelassen werden, und `--dry-run` gibt dasselbe aus, ohne etwas zu ändern. Forks, die bis dahin gesichert wurden, werden in einer Warnung mit ihren IDs genannt, weil eine andere Config einen davon als Original haben kann. Bereits gespeicherte Snapshots werden nicht gelöscht.

Aktualisieren Sie rdc auf jedem Computer, der die Config mitnutzt, bevor Sie `--include-forks` verwenden: rdc 4.0.1 verwirft diese Einstellung beim Speichern der Config.

## Binden und bereitstellen

Eine Strategie, die an keine Maschine gebunden ist, wird nie bereitgestellt. Das Binden ändert nur die lokale Config, die Maschine bleibt also bis zu einem Deployment unberührt.

1. Binden: `rdc backup strategy bind hourly-hot --machine server-1`. Rückgängig mit `unbind`.
2. Vorschau: `rdc backup schedule -m server-1 --dry-run`. Sie listet jede Strategie als `created`, `updated`, `unchanged` oder `removed` auf.
3. Bereitstellen: `rdc backup schedule -m server-1`. Wiederholen Sie es nach jeder Änderung an einer Strategie oder Bindung. Wurde die letzte Strategie deaktiviert oder ihre Bindung gelöst, entfernt dieser Befehl die Timer von der Maschine. Bis dahin laufen sie weiter. Der Befehl fragt vorher nach, denn damit endet jedes geplante Backup auf dieser Maschine, und Timer einer anderen Config können genauso aussehen. Ein Skript bestätigt dies mit `--adopt-origin`.

Das Deployment berührt nur Zeitpläne, deren Inhalt sich geändert hat, eine Wiederholung bewirkt also nichts. Läuft ein Backup für eine Strategie, die sich ändern soll, hält das Deployment mit einem Hinweis an, es abzubrechen oder `--force` zu übergeben, was die Änderung beim nächsten Tick anwendet, ohne den Lauf zu beenden. `--reset-failed` löscht nach einem erfolgreichen Deployment die Aufzeichnung früherer fehlgeschlagener Läufe auf der Maschine und ist standardmäßig aus, damit frühere Fehler für die Alarmierung sichtbar bleiben.

Das Deployment vergleicht die neuen Timer mit denen auf der Maschine. Es nennt jedes Original, das seltener gesichert würde, mit der längsten Lücke oder der Zahl der Backups pro Woche, vorher und nachher. Mehrere Backups innerhalb einer Stunde zählen als eines. Ein Mensch wird darauf hingewiesen und das Deployment läuft weiter, ein KI-Agent wird abgewiesen. Eine Zeit, die auf der Maschine selbst mit `systemctl edit` gesetzt wurde, bleibt gültig und wird nicht verglichen.


## Ausführen, prüfen und abbrechen

```bash
rdc backup run weekly-cold -m server-1
rdc backup status -m server-1
rdc backup cancel weekly-cold -m server-1
```

`run` startet ein Backup sofort, auch wenn keine Timer bereitgestellt sind. `status` zeigt Timer, jüngste Ergebnisse und eine Zeile pro Ziel und nennt jedes Repository, dessen eigenes Backup stehengeblieben ist. Ein Fork, den kein Zeitplan abdeckt, wird als optional aufgeführt und ist kein Befund. Ohne Strategienamen wirkt der Befehl auf alle.

## Große Repositories aus häufigen Strategien heraushalten

Ein großes, vollständig neu erzeugbares Repository oder eines, dessen Backup länger als das Intervall dauern würde, gehört über `--include` in eine wöchentliche Strategie, denn ein Überlauf verwirft jede Timer-Auslösung während seiner Dauer ([Cold-Snapshots](/de/docs/backup-restore-cold)). Oft genügt es, nur die Rohquellen zu sichern.

## Pool-Speicher und Unterbrechungen

Jeder Lauf arbeitet von einem kurzlebigen Snapshot des Datastores aus, sodass die Daten konsistent sind, während Repositories weiterschreiben. Bis der Lauf endet, hält dieser Snapshot gemeinsame Blöcke fest, daher geben Löschungen und [Trims](/de/docs/repositories-storage#reclaim-space-with-trim) weniger Platz frei. Der [Speicher-Zustandsbericht](/de/docs/monitoring#storage-health) zeigt, wie viel festgehalten wird. Ein Stopp oder Neustart bricht die Übertragung ab, und der nächste Lauf macht mit den bereits gespeicherten Zellen weiter.

## Verwandte Themen

- [Backup & Wiederherstellung](/de/docs/backup-restore)
- [Backup-Ziele](/de/docs/backup-destinations)
- [Aufbewahrung und Speicher](/de/docs/backup-restore-retention)
