---
title: "Ressourcenlimits von Repositories"
description: "Arbeitsspeicher, CPU, Platten-E/A und Prozessanzahl eines Repositorys begrenzen und ihm ein RAM-Volume geben."
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: de
sourceHash: "80b5e823cf4a4121"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# Ressourcenlimits von Repositories

Ein Repository hat standardmäßig kein Limit für Arbeitsspeicher, CPU oder E/A, sodass ein ausgelastetes Repository dem Host und jedem anderen Repository darauf Ressourcen wegnehmen kann. Ein Limit begrenzt das Repository als Ganzes: seine Container, sein Rediaccfile mit `up()` und `down()` und sein RAM-Volume.

## Limits setzen

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| Flag | Bedeutung |
|---|---|
| `--memory-max` | Obergrenze für den Arbeitsspeicher (`10G`). An der Grenze wird einer der Container des Repositorys per OOM beendet und nichts außerhalb des Repositorys |
| `--memory-high` | Drosselpunkt unterhalb der Obergrenze, ab dem Speicher stärker zurückgefordert wird |
| `--cpu-max` | CPU-Obergrenze in Kernen (`4`, `2.5`) oder als Prozentsatz (`250%`) |
| `--io-max` | Obergrenze für die Platte: eine beliebige Teilmenge von `rbps=`, `wbps=` (Bytes pro Sekunde), `riops=`, `wiops=` (Operationen pro Sekunde) |
| `--pids-max` | Obergrenze für Prozesse |
| `--ram-volume` | Größe des RAM-Volumes (siehe unten) |
| `--clear-limits` | Jedes Limit und das RAM-Volume entfernen |
| `--force` | Eine Speicher-Obergrenze unterhalb der aktuellen Nutzung des Repositorys erlauben |

- Der Wert `max` entfernt ein einzelnes Limit, zum Beispiel `--memory-max max` oder `--io-max wbps=max`.
- Eine Änderung gilt ohne Neustart für das laufende Repository.
- Wird die Obergrenze erreicht, wird nur der Container beendet, der den größten Prozess hält. Die anderen Container und alle anderen Repositories laufen weiter.
- `rdc machine status` zeigt die Speichernutzung gegenüber der Obergrenze, OOM-Kills und das RAM-Volume und nennt jedes Repository ohne Speicher-Obergrenze.

## Wer Limits ändern darf

Die Container, das Rediaccfile und die Terminalsitzungen des Repositorys können seine Limits weder lesen noch ändern. Ein KI-Agent, der die Limits eines Grand-Repositorys ändert, braucht `REDIACC_ALLOW_GRAND_REPO`, wie bei einer Pfad-Freigabe. Ein Fork braucht nichts.

Ein Fork erbt die Limits und das RAM-Volume seines Originals, sodass ein Fork eines begrenzten Repositorys nie unbegrenzt läuft.

## RAM-Volume

`--ram-volume 8G` gibt dem Repository eine RAM-Disk unter `.ram` in seinem Mount. Container binden einen Pfad darin wie jeden Repository-Pfad ein, zum Beispiel `./.ram/data:/var/lib/data`.

Seine Seiten zählen auf die Speicher-Obergrenze, die daher mindestens 1 GB über der Volume-Größe bleiben muss. `--memory-max 10G --ram-volume 8G` wird akzeptiert, und `--memory-max 8G --ram-volume 8G` wird abgelehnt.

| Ereignis | Was verloren geht |
|---|---|
| `repo down --unmount`, geplanter Neustart | Alles, was `down()` nicht sichert |
| Absturz, Stromausfall, ungeplanter Neustart | Alles seit dem letzten `down()` |
| Backup oder Fork | Das Volume ist nicht Teil des Images. Das `up()` eines Forks stellt aus der letzten Sicherung des Originals wieder her |

Solange das Volume eingebunden ist, erhalten `up()` und `down()` `REDIACC_RAM_DIR`. Das Muster: Stellen Sie in `up()` gesicherte Daten nur dann nach `$REDIACC_RAM_DIR` wieder her, wenn `$REDIACC_RAM_DIR/.restored` fehlt, und legen Sie dann diese Markierung an. Stoppen Sie in `down()` die Dienste und kopieren Sie dann die Daten in ein Sicherungsverzeichnis im Repository.

## Egress eines Forks

`--egress <policy>` legt fest, was ein Fork im Netzwerk erreichen darf: `none`, `registry`, `open` oder eine durch Kommas getrennte Host-Liste. `--egress-shells bound|exempt` wählt, ob Terminal- und VS-Code-Shells dieser Richtlinie folgen.

## Verwandte Themen

- [Repositories](/de/docs/repositories)
- [Speicher und Dimensionierung](/de/docs/repositories-storage)
- [Dienste](/de/docs/services)
