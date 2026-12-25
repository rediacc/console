---
title: "Backup & Wiederherstellung"
description: "Verschlüsselte Repositories als Snapshot in Chunk-Storage sichern, wo nur geänderte Zellen hochgeladen werden und sich jeder Snapshot direkt wiederherstellen lässt, oder eine Kopie auf einer anderen Maschine aufbewahren."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7
language: de
sourceHash: "0d2da61a5cca09fd"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Backup & Wiederherstellung

Rediacc sichert verschlüsselte Repositories und stellt sie auf derselben oder einer anderen Maschine wieder her. Was die Maschine verlässt, ist Chiffretext, und für die Wiederherstellung wird der Datenträgerschlüssel des Repositorys aus der Config benötigt.

Es gibt zwei unabhängige Wege. Ein Repository, das auf dem einen Weg gesichert ist, ist auf dem anderen nicht gesichert.

| Weg | Befehl | Verwendung |
|------|---------|-----|
| Snapshots in Chunk-Storage | `rdc backup snapshot` | Ein Verlauf, in dem man zurückgehen kann. Der Hauptweg |
| Eine Kopie auf einer anderen Maschine | `rdc repo push`, `rdc repo pull` | Der aktuelle Stand auf Hardware unter direkter Kontrolle. Kein Cloud-Konto |

## Snapshot erstellen

```bash
rdc backup snapshot my-app
rdc backup manifests my-app
rdc backup usage
```

Der erste Lauf lädt jede beschriebene Zelle hoch. Spätere Läufe laden nur Zellen hoch, die der Store noch nicht hält, und jeder Snapshot lässt sich direkt wiederherstellen, ohne Kette von Inkrementen. Snapshots brauchen einen Account-Server, den die Maschine erreicht, und ein lizenziertes Repository. Ohne sie wird der Befehl abgelehnt, auch mit `--dry-run`. Siehe [Snapshots](/de/docs/backup-restore-snapshots).

## Wiederherstellen

`rdc backup restore` macht aus einem Backup ein lebendes Repository. Es ist derselbe Befehl für Chunk-Storage und für eine Kopie, die ein Push auf einer Maschine hinterlassen hat.

**Die erste Regel der Wiederherstellung:** Arbeiten Sie nie an der einzigen Kopie eines Kunden. Erstellen Sie zuerst eine Kopie, und stellen Sie an einem neuen Ort wieder her.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-yesterday --at <snapshot-id> --up
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

1. Listen Sie die vollständigen Snapshot-IDs mit `rdc backup manifests my-app -o json` auf; die Tabelle zeigt eine Kurzform. Die Liste enthält auch die Snapshots der Forks des Repositorys und die von Maschinen, auf denen es früher lag, jeweils mit Repository und Maschine.
2. Wählen Sie den Zeitpunkt mit `--at`, das eine Snapshot-ID oder eine RFC-3339-Zeit akzeptiert. Eine Zeit wird zum neuesten Snapshot dieses Repositorys von dieser Maschine zu oder vor diesem Zeitpunkt aufgelöst, und eine Zeit ohne früheren Snapshot wird abgelehnt. Bevor die Wiederherstellung etwas liest, nennt sie Repository, Maschine und Zeit, von denen der Snapshot stammt. Gehört der Snapshot zu einem anderen Repository, etwa einem Fork, fragt sie zuerst nach, und ohne Terminal bricht sie ab.
3. Benennen Sie das Ergebnis mit `--as`. Eine Wiederherstellung unter neuem Namen überschreibt nichts, und ein bereits vorhandener Name wird abgelehnt.
4. Mit `--up` stellen Sie das Repository nach der Übertragung bereit.

Bevor etwas abgelegt wird, öffnet die Wiederherstellung das zusammengesetzte Image testweise mit dem Datenträgerschlüssel aus der Config. Bei einem Fehler wird nichts abgelegt, und der Download bleibt für einen neuen Versuch bereitgestellt. `--allow-unopenable` legt ein Image ab, das aus der Zeit vor einer Änderung des Datenträgerschlüssels stammt.

In Rediacc gespeicherte Secrets kommen mit einer Wiederherstellung nicht zurück: Lassen Sie `--up` weg, setzen Sie sie mit `rdc repo secret set <repo> --key <KEY> --value - --current ""` neu und starten Sie das Repository dann mit `rdc repo up <repo>`. Siehe [Repository-Secrets](/de/docs/repositories-secrets).

| Flag | Wirkung |
|------|--------|
| `--from <storeId>` | Einen benannten Store lesen, ohne Ausweichweg. Siehe [Backup-Ziele](/de/docs/backup-destinations) |
| `--any-stream` | Mit `--at` auch die Backups von Forks und anderen Maschinen auflisten und fragen, welches verwendet werden soll. Ohne Terminal bricht der Befehl mit der Liste ab, und mit einer Snapshot-ID bestätigt das Flag, dass ein anderes Repository gemeint ist |
| `--path <file-or-dir>` | Nur diesen Pfad wiederherstellen, mit `--at` |
| `--to <dir>` | Mit `--path`, wohin er gelegt wird |
| `--no-seed` | Jeden Chunk aus dem Store holen, was beweist, dass der Store lesbar ist |
| `--salvage` | Mit `--as` über verlorene Chunks hinweg fortfahren. Siehe [Verifizieren und reparieren](/de/docs/backup-restore-verify) |

[Config Storage](/de/docs/config-storage) bringt den Datenträgerschlüssel auf einer frischen Maschine zurück.

Ein Backup lässt sich nur mit dem Datenträgerschlüssel seines Repositorys öffnen, und das Konto hat ihn nie in lesbarer Form. Der Datenträgerschlüssel steht in der Config des Arbeitsrechners, der das Repository angelegt hat.

- **Mit Config Storage.** Führen Sie `rdc auth login` aus, dann `rdc vault enable`, fügen Sie die neue Maschine hinzu und stellen Sie wieder her. Ein Entsperrschlüssel oder der Recovery-Code öffnet den Config Storage.
- **Ohne Config Storage.** Kopieren Sie die Config-Datei des alten Arbeitsrechners, oder eine Sicherung dieser Datei, in das Config-Verzeichnis und geben Sie sie mit `--config <name>` an. Ist keine Kopie mehr vorhanden, kann niemand die Backups öffnen. `rdc vault enable` beugt dem vor, sofern der Befehl vor dem Verlust ausgeführt wurde.

## Aufbewahrung

Der Server bereinigt Snapshots nach einer Aufbewahrungsrichtlinie pro Repository-Abstammungslinie. Legen Sie eine fest mit `rdc backup retention set my-app --keep-daily 7 --keep-weekly 4`. Regeln, Vorschauen und verzögertes Löschen stehen unter [Aufbewahrung und Speicher](/de/docs/backup-restore-retention).

## Gehosteter Backup-Speicher

Die Seite Storage des Portals unter `/account/backup-storage` zeigt die Nutzung des gehosteten Backups gegenüber dem Kontingent des Tarifs und die Repositories, die es nutzen. Eine Maschine mit einer kostenlosen Lizenz hat kein gehostetes Backup. Über dem Kontingent bleiben vorhandene Backups erhalten, und neue Uploads werden blockiert, bis die Nutzung sinkt oder der Tarif wächst.

## In diesem Abschnitt

- [Snapshots](/de/docs/backup-restore-snapshots): Funktionsweise, Kosten und Grenzen.
- [Cold-Snapshots](/de/docs/backup-restore-cold): anwendungskonsistente Läufe.
- [Maschine-zu-Maschine-Kopien](/de/docs/backup-restore-machine-copy): Push, Pull und Migration.
- [Aufbewahrung und Speicher](/de/docs/backup-restore-retention): Richtlinie, verzögertes Löschen, Nutzung.
- [Verifizieren und reparieren](/de/docs/backup-restore-verify): Stufenleiter, Prüfung des Datenträgerschlüssels, Salvage.
- [Backups der kritischen Stufe](/de/docs/backup-restore-critical): Ziele, Hooks, Zellgröße.
- [Geplante Backups](/de/docs/backup-restore-schedules): Strategien und Timer.

## Verwandte Themen

- [Backup-Ziele](/de/docs/backup-destinations)
- [Backup-Download](/de/docs/backup-download)
- [Bereinigung](/de/docs/pruning)
