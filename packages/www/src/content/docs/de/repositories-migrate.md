---
title: "Ein Repository migrieren"
description: "Ein Repository mit kurzer Ausfallzeit auf eine andere Maschine verschieben und nach fehlgeschlagenen Vorgängen Überbleibsel bereinigen."
category: "Guides"
tags:
  - repositories
  - operations
subcategory: workloads
order: 4.4
language: de
sourceHash: "43077971f9f377e3"
sourceCommit: "56c804ff06f0195b2f8e3d6748a08b1097e9fdf1"
---

# Ein Repository migrieren

`rdc repo migrate` verschiebt ein Repository von einer Maschine auf eine andere. Die erste Kopie entsteht, während die App läuft. Dann stoppt die App, die Änderungen seither folgen, und sie startet auf der neuen Maschine. Die Ausfallzeit besteht aus dem Herunterfahren der App, dieser letzten Kopie und dem Start auf der neuen Maschine, meist Sekunden bis wenige Minuten.

```bash
rdc repo migrate my-app@server-1 --to server-2
```

## Wie eine Migration abläuft

1. **Vorkopie.** Die Daten werden übertragen, während das Repository auf der Quelle weiterläuft.
2. **Umschaltung.** Das Repository stoppt auf der Quelle, ein letzter Durchgang synchronisiert die verbleibenden Änderungen, und das Repository startet auf dem Ziel.
3. **Wechsel.** Das Routing zeigt auf die neue Maschine, und DNS wird aktualisiert, außer `--skip-dns` wird angegeben.

Standardmäßig werden die Quell-Images gelöscht, sobald der Umzug gelingt. Mit `--keep-source` behalten Sie sie.

![Repository Live Migration](/img/repo-migrate-flow.svg)

## Optionen

| Option | Beschreibung |
|---|---|
| `--to <place>` | Zielmaschine oder -cluster |
| `--provision <provider>` | Das Ziel zuvor über einen Cloud-Anbieter bereitstellen, zum Beispiel `hetzner` oder `linode` |
| `--checkpoint` | Wird derzeit nicht akzeptiert. Die App startet auf dem Ziel frisch von ihrem Datenträger |
| `--bwlimit <limit>` | Übertragungslimit, zum Beispiel `12.5M`, `12Mi` oder `100Mbps` |
| `--skip-dns` | DNS-Einträge unverändert lassen |
| `--keep-source` | Die Quell-Images nach einem erfolgreichen Umzug behalten |
| `--delta-base <guid>`, `--strategy <strategy>` | Erweiterte Steuerung des Deltas bei der Umschaltung. Siehe [Delta-Übertragung](/de/docs/repo-branching-delta) |

## Push oder Migrate

| | `repo push` | `repo migrate` |
|---|---|---|
| Vorgang | Kopieren | Verschieben |
| Quelle danach | Unverändert | Entfernt, außer mit `--keep-source` |
| Ausfallzeit | Keine | Kurze Umschaltung |
| DNS-Update | Nein | Ja, außer mit `--skip-dns` |
| Typische Verwendung | Backup, Staging-Klon | Maschinenersatz |

## Überbleibsel bereinigen

Nach dem Löschen von Repositories oder der Erholung von fehlgeschlagenen Vorgängen können verwaiste Mount-Verzeichnisse und Lock-Dateien zurückbleiben. Zeigen Sie die Vorschau und entfernen Sie sie dann:

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Entfernt werden nur Ressourcen ohne passendes Repository-Image, und nicht leere Mount-Verzeichnisse werden nie entfernt. Alle Optionen stehen unter [Bereinigung](/de/docs/pruning).

## Verwandte Themen

- [Repositories](/de/docs/repositories)
- [Tutorial zur Live-Migration](/de/docs/tutorial-live-migration)
- [Migrationsleitfaden](/de/docs/migration)
