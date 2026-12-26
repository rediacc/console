---
title: "Backups der kritischen Stufe"
description: "Ein Schutzziel für ein Repository festlegen, das Minuten statt eines Tages verlieren darf, die Anwendung mit einem Hook ruhigstellen und die Zellgröße abstimmen."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.6
language: de
sourceHash: "ee55e3ed023ec27a"
sourceCommit: "e74547261db50cfecb370f1611f0eb33b10900e4"
---

# Backups der kritischen Stufe

Ein Repository, das Minuten statt eines Tages verlieren darf, legt ein Schutzziel fest. Snapshots laufen dann in kurzem Takt, es werden nur geänderte Zellen hochgeladen, und das Konto überwacht das Ziel.

## Ein Ziel festlegen

```bash
rdc backup churn mail --samples 12 --interval 5m
rdc backup strategy set nightly-hot --repo-rpo mail=15m
rdc backup strategy set nightly-hot --rpo 15m
```

1. Messen Sie mit `rdc backup churn`, wie stark sich das Repository ändert. Das Ergebnis liefert eine Hochrechnung und eine Empfehlung für die Zellgröße.
2. Legen Sie das Ziel für ein Repository mit `--repo-rpo <repo>=<duration>` fest, oder für jedes Repository, das die Strategie abdeckt, mit `--rpo <duration>` (mindestens `5m`, `none` löscht es).
3. Lesen Sie die monatliche Kostenschätzung, die der Befehl ausgibt. Ein Repository ohne Messung wird abgelehnt, bis `churn` gelaufen ist oder `--no-estimate` übergeben wird. `--dry-run` zeigt die Änderung, ohne sie zu schreiben.

Das Ziel ist ein Verlustfenster: die Zeit zwischen der letzten Änderung, die eine Wiederherstellung zurückbringen kann, und einem Ausfall, Upload-Zeit eingeschlossen. Ein Lauf, der später als das Ziel endet, ist ein Verfehlen, selbst wenn der Snapshot gelingt. `rdc machine health` zeigt den erreichten Wert neben dem Ziel.

Ein unverändertes Repository erzeugt einen Lauf mit `unchanged`, statt eines neuen Snapshots. Jeder Lauf hat eine Frist, sodass ein hängender Lauf beendet wird und als Verfehlen zählt. Repositories einer Maschine teilen sich einen einzigen Laufplatz.

## Alarme bei verfehltem Ziel

Ein Stream mit Ziel sendet einen eigenen Alarm, wenn sein nächster Lauf überfällig ist oder seine letzten drei Läufe das Ziel verfehlt haben, höchstens einmal pro Stream und 6 Stunden. Der Alarm nennt das Ziel, den erreichten Wert und den Grund. Die Erkennung läuft stündlich, ein Alarm kann ein Verfehlen daher um bis zu eine Stunde verzögert melden. Ein Stream ohne Ziel bleibt bei der täglichen Übersicht.

## Hook vor dem Backup

Ein Repository kann seine Anwendung rund um das Einfrieren mit zwei optionalen Rediaccfile-Funktionen ruhigstellen.

```bash
backup_prepare() { docker exec db psql -c "CHECKPOINT"; }
backup_finish()  { :; }
```

Bei einem Hot-Lauf wird `backup_prepare` ausgeführt, das Dateisystem eingefroren, und `backup_finish` läuft danach immer, auch nach einem fehlgeschlagenen Prepare. Der Upload beginnt erst, wenn `backup_finish` zurückkehrt, sodass die Anwendung während des Uploads nie angehalten wird. Jede Funktion läuft standardmäßig nach 30 Sekunden in einen Timeout (höchstens 300) und wird danach beendet. Ein Snapshot, der den Hook genutzt hat, wird als `app-quiesced` festgehalten, einer ohne als `crash-consistent`. Ein Cold-Lauf nutzt den Hook nie.

Der Hook ist Repository-Code und läuft ohne die Backup-Zugangsdaten. Ein Hook, der fehlschlägt oder in den Timeout läuft, wird festgehalten und gemeldet, und ein Finish im Timeout alarmiert sofort, weil die Anwendung noch ruhiggestellt sein kann.

## Zellgröße

Die Standardzelle ist 4 MiB groß. Ein Repository mit kleinen, verstreuten Schreibvorgängen, etwa ein Mail-Store, lädt bei 1 MiB weit weniger Bytes hoch, während große, zusammenhängende Schreibvorgänge von einer kleineren Zelle nicht profitieren. `rdc backup churn` empfiehlt eine Größe, und `--repo-cell-size mail=1M` wendet sie bei `strategy set` an.

Eine Änderung der Zellgröße setzt das Repository neu auf: Jede Zelle wird erneut hochgeladen und als live berechnet, bis die Aufbewahrung die alte Kette verwirft, und Forks auf dem alten Raster deduplizieren nicht mehr. Ein geplanter Lauf ändert das Raster nie von selbst. Eine Größe, die das Image in mehr als 262.144 Zellen teilen würde, wird abgelehnt.

## Verwandte Themen

- [Aufbewahrung und Speicher](/de/docs/backup-restore-retention)
- [Geplante Backups](/de/docs/backup-restore-schedules)
- [Verifizieren und reparieren](/de/docs/backup-restore-verify)
