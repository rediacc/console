---
title: "Delta-Push und -Pull"
description: "Zwischen Maschinen nur die geänderten Blöcke eines Repositorys übertragen, mit einer unveränderlichen Basis auf beiden Seiten."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.2
language: de
sourceHash: "d8c930220364651e"
sourceCommit: "b389db63c496da16f6b73e9c0f0b6bf3becb1395"
---

# Delta-Push und -Pull

Existiert dieselbe unveränderliche Basis auf zwei Maschinen, bewegen `rdc repo push` und `rdc repo pull` nur die geänderten Blöcke statt des ganzen verschlüsselten Images. Ein Repository mit 1 GB und wenigen geänderten Blöcken überträgt in Megabytes.

## Automatisches Delta

Im Normalfall ist kein Flag nötig. Nach einem vollständigen Push behält die CLI das gepushte Image als unveränderliche Basis auf beiden Maschinen und hält es fest. Der nächste Push dieses Repositorys liefert nur das Delta.

```bash
rdc repo push my-app:work --to backup-1    # first push: full transfer, keeps a base
rdc repo push my-app:work --to backup-1    # later pushes: changed blocks only
```

Ein vollständiger erneuter Push eines vorhandenen Forks braucht `--force`, weil er das ganze Image ersetzt.

## Eine Basis festlegen

```bash
rdc repo push my-app:work --to backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --force
```

- `--delta-base <guid>` nennt einen unveränderlichen Commit, der auf beiden Maschinen existiert. Er muss auf beiden Seiten identisch sein, was ein Commit oder ein Fork mit `--immutable` garantiert.
- `--strategy <auto|physical|shared>` steuert, wie geänderte Blöcke erkannt werden. `auto` ist in fast allen Fällen richtig.
- `pull --force` überschreibt ein vorhandenes lokales Repository.

## Grenzen

- Die Delta-Übertragung funktioniert nur zwischen Maschinen. Ein Push in Cloud-Objektspeicher sendet immer das vollständige Image.
- Die Basis muss auf beiden Maschinen vorhanden und byte-identisch sein.

Einen durchgespielten Lauf zeigt das [Tutorial zur Delta-Übertragung](/de/docs/tutorial-delta-transfer).

## Verwandte Themen

- [Git-ähnliches Branching](/de/docs/repo-branching)
- [Ein Repository migrieren](/de/docs/repositories-migrate)
