---
title: "Commits zusammenführen und aufräumen"
description: "Einen Fork oder Commit in einen anderen zusammenführen, ohne ein lebendes Repository zu verändern, dann nicht erreichbare Commits einsammeln und Refs prüfen."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.1
language: de
sourceHash: "825a40ffd0b50bf9"
sourceCommit: "87a3d0cb9f85285dcb8ea5bdebfe149e17b06002"
---

# Commits zusammenführen und aufräumen

`rdc repo merge` bringt einen Quell-Commit oder -Fork in einen Ziel-Arbeits-Fork. Das Ergebnis wird in einer Kopie aufgebaut und eingetauscht, sodass ein unterbrochenes Merge das ursprüngliche Ziel intakt lässt. `rdc repo gc` und `rdc repo admin fsck` halten den Commit-Store ordentlich. Das Modell hinter Commits und Branches beschreibt [Git-ähnliches Branching](/de/docs/repo-branching).

## Merge

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --force
rdc repo merge my-app:feature --from my-app:hotfix --resolve theirs
```

| Option | Beschreibung |
|---|---|
| `--from <source>` | Quell-Commit oder -Fork. Erforderlich |
| `--force` | Ein eingebundenes oder laufendes Ziel zuerst herunterfahren, dann zusammenführen. Ohne es wird ein solches Ziel abgelehnt |
| `--resolve <ours\|theirs>` | Dateiweises Drei-Wege-Merge. Dateien, die auf beiden Seiten geändert wurden, behalten die Version des Ziels (`ours`) oder übernehmen die der Quelle (`theirs`) |
| `--base <guid>` | Gemeinsamer Vorfahre für das Drei-Wege-Merge. Standard ist der Parent des Quell-Commits oder der aktuelle Commit des Ziels |

Ohne `--resolve` übernimmt das Merge das ganze Quell-Image, das Ziel wird also zur Quelle. Mit `--resolve` werden Dateien, die nur auf einer Seite geändert wurden, von dieser Seite übernommen, und Dateien, die auf beiden Seiten geändert wurden, folgen dem Flag. Konfliktierende Pfade werden gemeldet:

```
Merged my-app:hotfix into my-app:feature (three-way); 1 conflict(s) resolved --theirs: [config/app.yaml]
```

Die Auflösung arbeitet mit ganzen Dateien. Sie erzeugt keine Hunks auf Zeilenebene und keine Konfliktmarkierungen.

## Nicht erreichbare Commits einsammeln

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

Ein Commit ist erreichbar, wenn ein Branch-Tip oder `HEAD` über die Parent-Kette zu ihm führt. `gc` listet die Commits auf der Maschine auf, die keine Ref erreicht, und löscht sie nur mit `--apply`. Ein eingebundener Commit oder ein Arbeits-Fork wird nie eingesammelt. Ebenso wenig die Daten, die ein Promote ersetzt hat: `gc` führt diese `pre-promote-`-Einträge getrennt auf, und `rdc repo delete <name>:pre-promote-<date>` löscht einen, der nicht mehr gebraucht wird. Schreiben Sie immer den Teil nach dem Doppelpunkt: Ohne ihn bezeichnet der Name die App selbst. Der Befehl wird dann abgelehnt, solange die Konfiguration einen Fork der App enthält, andernfalls löscht er die App.

## Refs prüfen

```bash
rdc repo admin fsck -m server-1
```

`fsck` ist schreibgeschützt. Es meldet hängende Refs (ein Branch oder `HEAD`, der auf einen Commit zeigt, der nicht auf der Maschine liegt) und verwaiste Commits (Commits, die keine Ref erreicht). Um verwaiste Commits zu löschen, sehen Sie sich zuerst die Vorschau von `rdc repo gc -m server-1` an und ergänzen dann `--apply`.

## Verwandte Themen

- [Git-ähnliches Branching](/de/docs/repo-branching)
- [rdc repo diff](/de/docs/repo-diff)
