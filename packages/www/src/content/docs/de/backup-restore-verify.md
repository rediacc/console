---
title: "Backups verifizieren und reparieren"
description: "Prüfen, dass Snapshots sich wiederherstellen lassen, nachweisen, dass der Datenträgerschlüssel passt, beschädigte Chunks reparieren, Verbleibendes retten und Fehleralarme lesen."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.5
language: de
sourceHash: "c85e91efbd4a61a6"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Backups verifizieren und reparieren

Ein Snapshot, der hochgeladen wurde, ist noch kein Snapshot, der sich wiederherstellen lässt. Jeder Snapshot trägt einen Verifizierungszustand, und die folgenden Prüfungen verändern ihn.

| Zustand | Gesetzt durch | Beweist |
|-------|--------|--------|
| `unverified` | Jeden neuen Snapshot | Noch nichts |
| `verified` | Die Stichprobe nach einem Lauf, `--deep` oder ein sauberer Durchlauf mit `--store` | Anker oder gespeicherte Chunks entsprechen ihren Hashes |
| `proven` | `rdc backup check` oder `--restore-test` | Der Datenträgerschlüssel öffnet echte Inhalte |
| `failed` | Jede Prüfung, die ein Problem fand | Man darf sich nicht darauf verlassen |

Ein `failed`-Snapshot bleibt fehlgeschlagen, bis eine Prüfung besteht, die dieselben Daten gelesen hat. Die Aufbewahrung behält außerdem den neuesten `verified`- und den neuesten `proven`-Snapshot jedes Streams, und das Löschen eines von beiden wird abgelehnt.

## Eine Prüfung ausführen

```bash
rdc backup verify my-app --deep
rdc backup verify my-app --store
rdc backup verify my-app --restore-test
rdc backup check my-app
```

- `--deep` hasht jede Zelle auf der Maschine erneut.
- `--store` lässt den Server jeden gespeicherten Chunk erneut hashen und jeden fehlenden oder beschädigten benennen. Geprüft werden das Repository mit seinen Forks und seinen Kopien auf anderen Maschinen, weil sie sich Chunks teilen.
- `--restore-test` stellt den Snapshot des Ankers unter einem Wegwerfnamen aus dem Store wieder her, vergleicht ihn und löscht die Kopie. `--restore-to <machine>` führt es woanders aus, wenn es der Quelle an freiem Platz fehlt.
- `rdc backup check` nimmt den neuesten Snapshot dieses Repositorys von seiner Maschine, öffnet dessen Verzeichnis mit dem Datenträgerschlüssel und stellt eine Datei in einem Scratch-Verzeichnis wieder her. Prüfen Sie einen Fork als `name:tag`. `--path <file>` wählt die Datei. Ein Snapshot ohne gespeichertes Verzeichnis ist nicht `proven`.

Die ersten drei lassen sich nicht kombinieren. Geplante Units halten keinen Datenträgerschlüssel, daher laufen `check` und `--restore-test` aus der CLI. Ein `check` jeden Monat und ein `--restore-test` jedes Quartal sind ein vernünftiger Takt.

## Geplante Verifizierung

`rdc backup schedule` ergänzt nach jedem Lauf eine Stichprobe zufälliger Zellen und einen täglichen Timer, der pro Lauf ein Repository vollständig verifiziert und dabei reihum alle durchgeht. Ein `verify`-Block der Strategie stimmt das ab.

## Die Wiederherstellung auf jeder Maschine beweisen

Eine Maschine, die nie einen Rundlauf gemacht hat, ist nicht gesichert.

1. Führen Sie `rdc backup snapshot my-app` aus.
2. Bestätigen Sie ihn mit `rdc backup manifests my-app -o json`.
3. Führen Sie `rdc backup restore my-app@server-1 -m server-1 --as my-app-drill --at <snapshot-id>` aus.
4. Vergleichen Sie die Kopie und führen Sie dann `rdc repo delete my-app-drill --yes` aus.

Das aktive Repository bleibt unberührt. Lassen Sie jede ältere Backup-Lösung weiterlaufen, bis dies bestanden ist.

## Reparieren und retten

```bash
rdc backup repair my-app --dry-run
rdc backup repair my-app
rdc backup restore my-app@server-1 -m server-1 --at <snapshot-id> --as my-app-salvage --salvage
```

`repair` lässt den Server jedes beschädigte Objekt erneut lesen, es nur löschen, wenn es weiterhin falsch ist, und die Zelle vom Anker der Maschine erneut hochladen. Es lehnt ab, solange ein Backup die Abstammungslinie hält, markiert betroffene Snapshots als `failed` und endet mit einem Wert ungleich null, wenn dem Anker ein Chunk fehlt. `--dry-run` ändert nichts.

`--salvage` ist für Snapshots, die sich nicht reparieren lassen. Es stellt nur unter einem neuen Namen wieder her, schreibt schlechte Zellen als Löcher, listet sie nach Byte-Bereich auf und endet mit einem Wert ungleich null und `restored-damaged`. Ein Loch im Verschlüsselungs-Header des Repositorys macht das Image unlesbar, aber eine einzelne Datei abseits einer schlechten Zelle lässt sich mit `--path` weiterhin wiederherstellen.

## Listing-Schlüssel

Snapshot-Verzeichnisse werden mit einem öffentlichen Schlüssel versiegelt, den die CLI installiert, wenn der Zeitplan bereitgestellt wird. `rdc backup toc-key sync my-app --dry-run` prüft ihn, und `--replace` tauscht einen abweichenden aus. Ein Snapshot ohne Verzeichnis lässt sich weiterhin vollständig wiederherstellen.

## Fehleralarme

Ein fehlgeschlagener Snapshot oder eine fehlgeschlagene Verifizierung oder ein Stream, der nicht mehr berichtet, erreicht das Konto als eine tägliche Übersichts-E-Mail pro Abonnement, gesteuert von der Einstellung zum Backup-Zustand auf der Portalseite Notifications. `rdc machine health` zeigt eine fehlgeschlagene Verifizierung und endet mit einem Wert ungleich null. Ziele ergänzen eigene Alarme, siehe [Backups der kritischen Stufe](/de/docs/backup-restore-critical).

## Verwandte Themen

- [Backup & Wiederherstellung](/de/docs/backup-restore)
- [Backup-Snapshots](/de/docs/backup-restore-snapshots)
