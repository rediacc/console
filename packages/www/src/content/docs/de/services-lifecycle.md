---
title: "Rediaccfile-Lifecycle"
description: "Healthchecks, Reparaturklassen, Timeouts und Reihenfolge beim Herunterfahren für Rediaccfile-Funktionen."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.1
language: de
sourceHash: "1421e5583a666d9d"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# Rediaccfile-Lifecycle

Neben `up()` und `down()` kann ein Rediaccfile den Zustand des Repositorys melden und es reparieren. Jede Funktion hat ein Zeitlimit, und `down()` bekommt immer die Gelegenheit, fertig zu werden, bevor Container stoppen. Die Grundlagen stehen unter [Dienste](/de/docs/services).

## Zustand

`health()` meldet den eigenen Zustand des Repositorys über seinen Exit-Code: `0` ok, `1` Warnung, `2` Fehler, `75` wärmt noch auf (eine Warnung). Es läuft bei `rdc repo health`, `rdc machine health` und im Health-Gate beim Deployment.

- Das `health()` jedes Rediaccfiles läuft, und die schlechteste Stufe zählt.
- Ein Repository, bei dem kein Rediaccfile `health()` definiert, meldet keine Prüfung, nie gesund.
- Ein Timeout ist bei `rdc repo health` und `rdc machine health` ein Fehler. Das Health-Gate beim Deployment liest ihn als noch aufwärmend und versucht es erneut.

## Reparatur

`repair()` läuft bei `rdc repo repair` und bei `rdc machine repair` für ein Repository, dessen `health()` nicht ok ist. Es läuft nur, wenn das `health()` der eigenen Datei nicht ok ist, und danach läuft `health()` erneut. Ein fehlgeschlagenes oder in einen Timeout gelaufenes `repair()` ist ein Fehler. Ein Repository, das noch aufwärmt, sollte in Ruhe gelassen werden.

`repair()` erhält `REDIACC_HEALTH_LEVEL` (`warning` oder `error`) und `REDIACC_HEALTH_OUTPUT` (das Ende der Ausgabe von `health()`). Eine Kommentarzeile legt fest, wie sicher die Funktion ist:

```bash
# rediacc:repair class=auto-safe
# rediacc:repair class=auto-with-backup window=only
```

| Klasse | Wer sie ausführt |
|---|---|
| `auto-safe` | `rdc machine repair` und `rdc repo repair` führen sie von selbst aus |
| `auto-with-backup` | Läuft nur mit `--with-backup`, nach einem erfolgreichen Snapshot |
| `operator-only` | Nie von selbst. `rdc repo repair` fragt zuerst oder nimmt `--yes`, und `rdc machine repair` führt sie nie aus |

Ein `repair()` ohne Deklaration ist `operator-only`. `window=only` beschränkt den Lauf auf das Wartungsfenster der Maschine (siehe [Überwachung](/de/docs/monitoring#repair)), außer `--window-override` wird übergeben. Deklarieren mehrere Zeilen eine Klasse, zählt die restriktivste.

## Timeouts

`up()` und `down()` erhalten je 10 Minuten. Ändern Sie das mit `--up-timeout` und `--down-timeout` oder mit `RENET_UP_TIMEOUT`, `RENET_DOWN_TIMEOUT`, `RENET_HEALTH_TIMEOUT` und `RENET_REPAIR_TIMEOUT` auf der Maschine. Ein Rediaccfile kann ein Limit mit einer Kommentarzeile anheben:

```bash
# rediacc:timeout up=20m down=15m backup=120s health=60s repair=10m
```

| Schlüssel | Standard | Obergrenze |
|---|---|---|
| `up` | 10 Minuten | 60 Minuten |
| `down` | 10 Minuten | 15 Minuten |
| `backup` | 30 Sekunden | 300 Sekunden |
| `health` | 30 Sekunden | 300 Sekunden |
| `repair` | 5 Minuten | 30 Minuten |

Eine Direktive hebt ein Limit nur an und wird auf ihre Obergrenze begrenzt, sodass ein Repository `down()` nicht zu einem Kill verkürzen kann. Unbekannte Schlüssel werden mit einer Warnung ignoriert. Bei einem Timeout wird die Funktion zum Stoppen aufgefordert und 10 Sekunden später beendet.

## Reihenfolge beim Herunterfahren

Die Container eines Repositorys stoppen erst, wenn sein `down()` beendet ist. Das gilt für `rdc repo down --unmount`, `machine converge`, einen Neustart des Docker-Dienstes des Repositorys und ein Herunterfahren des Hosts, und `down()` läuft pro Stopp einmal.

- Läuft `down()` in einem Pfad, der es zuerst braucht, etwa `repo down --unmount`, in einen Timeout, bleiben die Container am Laufen. `--force` macht trotzdem weiter.
- Läuft `down()` beim Herunterfahren des Hosts oder bei einem Dienstneustart in einen Timeout, wird es beendet, und der Stopp geht weiter.
- Ein Absturz des Docker-Daemons oder des Hosts oder ein Stromausfall überspringt `down()`.

## Verwandte Themen

- [Dienste](/de/docs/services)
- [Autostart und Wiederherstellung](/de/docs/autostart-recovery)
- [Überwachung](/de/docs/monitoring)
