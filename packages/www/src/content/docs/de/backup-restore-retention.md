---
title: "Backup-Aufbewahrung und Speicher"
description: "Festlegen, wie viel Snapshot-Verlauf erhalten bleibt, destruktive Anfragen verzögern und den aktiven und den wartenden Speicher ablesen."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.4
language: de
sourceHash: "c50ad125a89c5353"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Backup-Aufbewahrung und Speicher

Der Server setzt die Aufbewahrung über den Chunk-Store durch, daher ist keine clientseitige Bereinigung nötig. Eine Richtlinie gehört zu einer Repository-Abstammungslinie: Ein Repository und seine Forks teilen sich einen Verlauf, und eine Richtlinie, die für den Namen gesetzt wird, deckt die ganze Familie ab. Jeder Backup-Stream (ein Repository auf einer Maschine) ist außerdem für sich geschützt, sodass die Aufbewahrung nie die neuesten Snapshots eines Streams oder seinen aktuellen Anker entfernt und ein Fork, der seinen Verlauf bereinigt, die Untergrenze eines anderen Streams nicht verbrauchen kann.

Ist keine Richtlinie festgelegt, gilt ein Standard des Servers oder des Tarifs.

## Eine Richtlinie festlegen

```bash
rdc backup retention my-app
rdc backup retention preview my-app
rdc backup retention set my-app --keep-daily 7 --keep-weekly 4 --keep-monthly 6
rdc backup retention set my-app --stream <stream-id> --keep-last 3
rdc backup retention clear my-app
```

1. Lesen Sie die geltende Richtlinie und ihre Herkunft mit `rdc backup retention my-app`. Ohne Namen listet der Befehl nur die ausdrücklich gesetzten Richtlinien auf, eine App und ihre Forks in einer Zeile.
2. Mit `preview` sehen Sie, was die nächste Bereinigung löschen würde und wie viel Platz sie freigibt. Es wird nichts gelöscht.
3. Führen Sie `set` mit mindestens einer Regel aus. `set` ersetzt jede Regel, übergeben Sie also jedes Mal die ganze Richtlinie, und `set` ohne Regeln wird abgelehnt.
4. Mit `clear` kehren Sie zum Standard zurück. Dann gilt der Standard, und er löscht auch ältere Backups. Mit einem Fenster für verzögertes Löschen kann die Änderung später wirksam werden.

| Regel | Behält |
|------|-------|
| `--keep-last <n>` | Die jüngsten Snapshots |
| `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly <n>` | Den neuesten Snapshot jedes dieser Zeiträume, in der angegebenen Anzahl |
| `--keep-within <duration>` | Jeden Snapshot innerhalb dieser Spanne vor dem neuesten des Streams, etwa `24h` |
| `--stream <id>` | Wendet die Richtlinie auf einen Stream an |

Eine Strategie kann die Richtlinie für ihre Repositories tragen: `rdc backup strategy set daily --retention last=7,daily=7,weekly=4,monthly=6`, und `--retention none` entfernt sie. Die Richtlinie geht an die Apps, die die Strategie selbst abdeckt. Eine Strategie, die nur einen Fork abdeckt, setzt keine Richtlinie, weil sich ein Fork den Verlauf mit seiner App teilt. Aus demselben Grund entfernt eine Richtlinie für eine App auch alte Backups ihrer Forks.

Decken zwei Strategien mit unterschiedlichen Richtlinien dieselbe App ab, wird keine der beiden Richtlinien gesendet, und `rdc backup schedule` nennt beide Strategien. Geben Sie ihnen dasselbe `--retention`, nehmen Sie die App aus einer heraus, oder setzen Sie mit `retention set` eine Richtlinie für die App selbst. Eine bereits geltende Richtlinie bleibt bis dahin bestehen, und `rdc backup retention clear my-app` kehrt zum Standard zurück.

Die neuesten Snapshots, die eine Prüfung bestanden haben, sind zusätzlich geschützt, siehe [Verifizieren und reparieren](/de/docs/backup-restore-verify).

Ein einzelner Snapshot verschwindet mit `rdc backup snapshots delete my-app <snapshot-id>`, und Daten, die nur er nutzte, gibt die nächste Garbage Collection frei. Ein Snapshot eines Forks wird unter dem Namen seiner App abgelehnt, nennen Sie also den Fork, als `my-app:test`. Steht das Repository eines Snapshots nicht mehr in der Config, löscht ihn ein Mensch an einem Terminal und tippt dabei seine ID ein. Dasselbe gilt für `rdc backup purge --lineage <id>`, wenn von der App nur noch Forks übrig sind.

## Nach dem Löschen eines Repositorys

| Gelöscht | Seine Cloud-Backups |
|---------|-------------------|
| Eine App | Solange ihre Maschine den Datenträger behält, mindestens 7 Tage, bleiben sie, wie sie sind. Nach dieser Zeit und der Frist für die [verzögerte Zerstörung](#delayed-destruction) werden die neuesten Snapshots 90 Tage aufbewahrt, dann laufen sie ab. Mit `rdc repo delete my-app --now --purge-backups` werden alle gelöscht, wenn die Frist endet |
| Ein Fork | Sie bleiben und zählen auf das Kontingent des Tarifs, bis sie gelöscht werden |

Die Snapshots eines gelöschten Forks sind zusammen mit denen seiner App gespeichert. Ein Mensch löscht sie einzeln, wie oben beschrieben. `rdc backup purge my-app` löscht alle gemeinsam, zusammen mit jedem Backup der App, wenn die Frist für die verzögerte Zerstörung abgelaufen ist.

## Verzögerte Zerstörung

```bash
rdc backup immutability show
rdc backup immutability set 7
rdc backup undelete <snapshot-id>
```

Bei einem Fenster von `D` Tagen (0 bis 30, standardmäßig 7) warten das Löschen eines Snapshots, die Bereinigung eines Repositorys (`rdc backup purge`) und eine Änderung der Aufbewahrung, die weniger behält, jeweils `D` Tage und lassen sich bis dahin mit `undelete` oder `purge --cancel` rückgängig machen. Ein gelöschter Snapshot lässt sich weiter wiederherstellen, während er wartet, und Owner und Admins werden sofort benachrichtigt. Eine Änderung, die mehr behält, gilt sofort. Eine Bereinigung löscht die Daten, wenn das Fenster endet. Nach dem Löschen eines Snapshots oder einer Änderung, die weniger behält, werden die Daten `D + 7` Tage nach der Anfrage entfernt.

Grenzen: Der Account-Server setzt das Fenster durch, nicht der Objektspeicher, es ist also kein WORM-Speicher. Es schützt weder vor einem Owner oder Admin, der es aussitzt, noch vor dem Verlust des Speichers selbst, wenn es nur ein Ziel gibt.

## Aktiver und wartender Speicher

`rdc backup usage` meldet zwei Werte. Aktiv ist, was erhaltene Snapshots wiederherstellen können, und nur das zählt auf das Kontingent des Tarifs. Wartend ist Speicher, den kein erhaltener Snapshot mehr nennt, der 7 Tage Gnadenfrist vor dem Löschen hält und nicht berechnet wird.

Wartender Speicher ist auf das Doppelte des Plankontingents begrenzt. Über der Grenze wird einem Stream, der vor weniger als 60 Minuten committet hat, ein neuer Upload abgelehnt, bis er abgebaut ist, und der Lauf verfehlt sein [Schutzziel](/de/docs/backup-restore-critical). Ein Stream, der stündlich oder langsamer läuft, wird nie abgelehnt. `rdc backup reconcile --check` vergleicht das Ledger der gespeicherten Bytes mit dem Store und endet bei einer Abweichung mit 1.

## Verwandte Themen

- [Backup & Wiederherstellung](/de/docs/backup-restore)
- [Bereinigung](/de/docs/pruning)
- [Backup-Ziele](/de/docs/backup-destinations)
