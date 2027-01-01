---
title: "Repository-Speicher und Dimensionierung"
description: "Die Größe eines Repositorys ändern, freigewordenen Platz per Trim an den Pool zurückgeben und die Maschine Repositories automatisch wachsen lassen und trimmen lassen."
category: "Guides"
tags:
  - repositories
  - storage
subcategory: workloads
order: 4.1
language: de
sourceHash: "b29fc2faf638eb21"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Repository-Speicher und Dimensionierung

Die Größe eines Repositorys ist ein Maximum, keine Belegung: Das Repository belegt Datastore-Platz nur für tatsächlich geschriebene Daten. Drei Werkzeuge verwalten sie: Größenänderung für das Maximum, Trim, um freigewordene Blöcke an den Pool zurückzugeben, und eine Größenrichtlinie, die beides automatisch erledigt.

## Größe ändern

```bash
rdc repo expand my-app --size 5G    # online, grow-only, zero downtime
rdc repo resize my-app --size 20G   # offline, grow or shrink
```

`repo expand` funktioniert bei eingebundenem Repository und kann nicht verkleinern. `repo resize` braucht zuvor ein ausgehängtes Repository (`rdc repo down my-app --unmount`).

## Platz per Trim zurückholen

Das Löschen von Dateien in einem Repository gibt nur für dieses Repository Platz frei. `repo trim` gibt diese Blöcke online und ohne Ausfallzeit an den gemeinsamen Datastore-Pool zurück.

```bash
rdc repo trim -m server-1                  # every mounted repository plus the datastore
rdc repo trim my-app                       # one repository
rdc repo trim -m server-1 --report-only    # show reclaimable space, trim nothing
rdc repo trim -m server-1 --docker         # also clear stopped containers, dangling images and build cache
```

- Ein Repository unter einem aktiven Backup wird übersprungen und gemeldet, weil das Backup seine Blöcke noch referenziert.
- Ein zweiter Trim direkt nach dem ersten meldet 0 Bytes. Das ist erwartet.
- `--docker` entfernt nie getaggte Images. `--docker-volumes` entfernt zusätzlich ungenutzte Volumes, was Daten löscht, und steht nur in der CLI zur Verfügung. `--docker` läuft auch während eines Backups.

Für eine gründlichere Bereinigung des Docker-Speichers eines Repositorys nutzen Sie `rdc repo prune` (ein Dry-Run, bis `--apply` gesetzt ist).

## Automatische Größenrichtlinie

Eine Richtlinie aktiviert automatisches Online-Wachstum und geplante Trims. Die Maschine wendet Richtlinien alle paar Minuten an.

```bash
rdc repo policy set -m server-1 --auto-trim true                       # machine-wide default
rdc repo policy set my-app --auto-grow true --max-quota 50G            # per repository
rdc repo policy get my-app                                             # stored and effective policy
```

| Flag | Bedeutung | Standard |
|---|---|---|
| `--auto-grow` | Online wachsen, wenn das Dateisystem den Schwellenwert überschreitet | aus |
| `--max-quota` | Obergrenze für das automatische Wachstum. Erforderlich mit `--auto-grow`: Sie zu setzen ist die Zustimmung zur Überbelegung des Pools | keine |
| `--grow-threshold` | Belegter Prozentsatz des Dateisystems, der ein Wachstum auslöst | 85 |
| `--grow-step` | Wachstum pro Schritt: absolut (`10G`) oder als Prozentsatz (`20%`) | 20% |
| `--grow-when-free-bytes` | Auch wachsen, wenn der freie Platz unter diese Größe fällt | aus |
| `--auto-trim` | Geplante Trims ausführen | aus |
| `--trim-interval` | Mindestabstand zwischen Trims in Stunden | 24 |

Schutzvorkehrungen:

- Das automatische Wachstum lehnt ab, wenn der freie Platz des Pools unter einer Reserve liegt.
- Das automatische Wachstum wartet zwischen zwei Vergrößerungen desselben Repositorys und überschreitet nie `--max-quota`.
- Nichts verkleinert sich automatisch. Das Verringern des Maximums bleibt ein manuelles `repo resize` bei ausgehängtem Repository.
- Eine Einstellung pro Repository überschreibt den Standard der Maschine, und ein wiederholtes `policy set` ändert nur die übergebenen Flags.

Derselbe Befehl setzt die [Ressourcenlimits](/de/docs/repositories-limits).

## Verwandte Themen

- [Repositories](/de/docs/repositories)
- [Bereinigung](/de/docs/pruning)
- [Überwachung](/de/docs/monitoring)
