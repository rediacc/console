---
title: "rdc repo diff"
description: "Einen Git-ähnlichen Diff auf Dateiebene zwischen zwei per Copy-on-Write geforkten Repositories zeigen, ohne beide Bäume einzubinden oder von Hand zu durchlaufen."
category: Reference
tags:
  - forking
  - storage
subcategory: commands
order: 40
language: de
sourceHash: "e9e14218b4e35ca9"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# rdc repo diff

`rdc repo diff` listet die Dateien auf, die sich zwischen zwei verwandten Repositories geändert haben: einem Fork und seinem Original oder zwei beliebigen Repositories, die einen Copy-on-Write-Vorfahren teilen. Der Befehl ist schreibgeschützt. Er läuft auf der Maschine, und sein Aufwand folgt der Zahl der geänderten Blöcke statt der Repository-Größe, sodass ein Repository mit 1 GB und eines mit 100 GB bei denselben Änderungen gleich lange brauchen.

## Wann man es nutzt

- Sehen, welche Dateien ein KI-Agent in einem Fork der Produktion berührt hat, bevor die Änderung zurückgeführt wird.
- Nach einer Wiederherstellung bestätigen, dass der erwartete Dateisatz zurückkam und sonst nichts abgewichen ist.
- Die angesammelte Abweichung eines langlebigen Forks prüfen.

Beide Seiten müssen einen Copy-on-Write-Vorfahren teilen, nicht verwandte Repositories lassen sich daher nicht vergleichen.

## Einen Diff ausführen

```bash
rdc repo diff my-app:fork1                      # against the recorded parent
rdc repo diff my-app:fork1 --base my-app:latest # against any related repository
```

Die positionale Ref ist das Ziel (neue Seite). `--base` ist die alte Seite und steht standardmäßig auf dem in der lokalen Config festgehaltenen Parent.

```
M  hello.txt

1 file changed: 0 added, 1 modified, 0 deleted, 0 renamed
```

`A` ist hinzugefügt, `M` geändert, `D` gelöscht und `R` umbenannt.

## Optionen

| Option | Beschreibung |
|---|---|
| `--base <ref>` | Repository, gegen das verglichen wird |
| `--name-only` | Ein Pfad pro Zeile, ohne Statusbuchstaben |
| `--stat` | Byte- und Blockänderung pro Datei, mit einer Summe |
| `--content [path]` | Unified Diff einer Textdatei. Binärdateien melden `Binary files differ` |
| `--fast` | Die Inhaltsbestätigung überspringen. Schneller, aber eine Datei kann zu Unrecht als geändert gemeldet werden |
| `-o json` | Strukturierte Ausgabe für Skripte und Agenten |

```bash
rdc repo diff my-app:fork1 --stat
rdc repo diff my-app:fork1 --name-only | xargs -I{} echo "review: {}"
rdc repo diff my-app:fork1 --content hello.txt
rdc repo diff my-app:fork1 -o json | jq '.data.entries[] | select(.status=="M")'
```

## JSON-Ausgabe

Das Ergebnis steht in `data` des Standard-Envelopes ([JSON-Ausgabe-Referenz](/de/docs/ai-agents-json-output)): die Zähler `added`, `modified`, `deleted` und `renamed`, `total_bytes_changed` und ein Array `entries`. Der Fortschritt geht nach stderr, sodass stdout für `jq` sauber bleibt.

| Eintragsfeld | Beschreibung |
|---|---|
| `status` | `A`, `M`, `D` oder `R` |
| `path`, `old_path` | Pfad auf der Zielseite. `old_path` erscheint bei Umbenennungen |
| `type` | `file`, `dir`, `symlink` oder `other` |
| `old_size`, `size` | Größe in Bytes auf jeder Seite |
| `bytes_changed`, `blocks_changed` | Menge der geänderten Daten, auf ganze Blöcke aufgerundet |
| `content_changed` | Ob sich der Inhalt geändert hat, nicht nur Metadaten |
| `mode_changed`, `uid_changed`, `gid_changed` | Metadatenänderungen, bei Zutreffen mit altem und neuem Wert daneben |
| `old_target`, `new_target` | Symlink-Ziele, bei geänderten Symlinks |

## Einschränkungen

- Eine Umbenennung wird nur erkannt, wenn dieselbe Datei ihre Identität behält. Löschen und Neuanlegen erscheint als Löschung plus Hinzufügung.
- `--content` behandelt nur Textdateien.
- Ein stark fragmentiertes Dateisystem verlängert den Lauf, selbst wenn sich wenige Bytes geändert haben.

## Verwandte Themen

- [Git-ähnliches Branching](/de/docs/repo-branching)
- [Repositories](/de/docs/repositories)
- [Git-Diff für verschlüsselte Disk-Images](/de/blog/git-diff-for-encrypted-disk-images)
