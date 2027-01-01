---
title: "Autostart & Wiederherstellung"
description: "Wie Autostart Repositories beim Booten hochfährt, wie der periodische Reconciler Repositories wiederherstellt, die später ausfallen, und wie man den Wiederherstellungszustand prüft."
category: "Guides"
tags:
  - operations
  - containers
subcategory: operations
order: 5
language: de
sourceHash: "03b14ffb143cdc05"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Autostart & Wiederherstellung

Repositories mit aktiviertem Autostart kommen beim Booten von selbst hoch. Fällt eines danach aus, holt es ein periodischer Reconciler zurück, ohne Abfrage und ohne manuellen Neustart. Das Aktivieren und Deaktivieren von Autostart beschreibt [Dienste: Autostart beim Booten](/de/docs/services-autostart).

## Wie Autostart funktioniert

Beim Aktivieren von Autostart wird dem verschlüsselten Volume des Repositorys eine zufällige Schlüsseldatei als zweite Entsperrmethode hinzugefügt, sodass die Maschine es ohne den Datenträgerschlüssel einbindet. Der Datenträgerschlüssel funktioniert unverändert weiter. Beim Booten bindet die Unit `rediacc-autostart.service` jedes Autostart-Repository ein, startet seinen Docker-Daemon und führt den Rediaccfile-Hook `up()` aus. Beim Herunterfahren führt sie `down()` aus, stoppt Docker und schließt die Volumes.

> **Sicherheitshinweis:** Die Schlüsseldatei öffnet das Repository ohne den Datenträgerschlüssel. Jeder mit Root-Rechten auf der Maschine kann Autostart-Repositories einbinden. Wägen Sie das gegen das Bedrohungsmodell ab, bevor Sie Autostart für sensible Repositories aktivieren.

Repositories, die vor dem schnellen Schlüsseldatei-Entsperren angelegt wurden, zahlen bei jedem Einbinden eine Schlüsselableitung von mehreren Sekunden. Sie umzustellen ist eine Aufgabe des Operators auf der Maschine, bei ausgehängtem Repository.

## Der periodische Reconciler

Der Boot-Autostart läuft einmal pro Boot, und der Router-Watchdog startet nur Container innerhalb eines eingebundenen Repositorys mit laufendem Docker-Daemon neu. Den Rest deckt der Reconciler ab. Die Unit `rediacc-autostart-reconcile.timer` feuert etwa alle 3 Minuten und prüft jedes Autostart-Repository:

1. Ist das Volume eingebunden?
2. Läuft sein Docker-Daemon?
3. Laufen seine Dienste?

Schlägt eine Prüfung fehl, bindet der Reconciler das Volume ein, startet den Daemon und führt `up()` aus, jeweils mit der Schlüsseldatei. Gesunde Repositories, Repositories, die einem laufenden [Cold-Backup](/de/docs/backup-restore-cold) gehören, und Repositories in ihrem Back-off-Fenster werden übersprungen.

| Ebene | Behandelt |
|-------|---------|
| Router-Watchdog | Einen Container, der in einem gesunden Repository abgestürzt ist |
| Reconciler | Ein Repository, dessen Volume oder Docker-Daemon verschwunden ist |

## Back-off und Fehlermarkierungen

Ein Repository, das sich nicht wiederherstellen lässt, wird mit wachsenden Abständen erneut versucht.

| Anzahl Fehlschläge | Wartezeit vor dem nächsten Versuch |
|---------------|------------------------------|
| 1 | 1 Minute |
| 2 | 2 Minuten |
| 3 | 5 Minuten |
| 4 | 15 Minuten |
| 5 | 30 Minuten |
| 6 und mehr | 60 Minuten |

Nach 5 aufeinanderfolgenden Fehlschlägen schreibt der Reconciler eine Markierungsdatei und protokolliert einen Fehler. Die Markierung übersteht die Log-Rotation und bedeutet, dass das Repository die Aufmerksamkeit des Operators braucht. Die automatische Wiederherstellung läuft weiter, mit einem Versuch alle 60 Minuten. Eine erfolgreiche Wiederherstellung entfernt die Markierung.

Häufige Ursachen:

- Eine nicht vertrauenswürdige oder abgelaufene Repository-Lizenz.
- Eine gelöschte Schlüsseldatei, wodurch es ohne den Datenträgerschlüssel keinen Weg zum Einbinden gibt.
- Ein defektes Rediaccfile, etwa mit Syntaxfehler oder einem `up()`, das immer fehlschlägt.

## Wiederherstellung prüfen

```bash
systemctl list-timers rediacc-autostart-reconcile.timer
journalctl -u rediacc-autostart-reconcile.service --since "1 hour ago"
ls /var/lib/rediacc/reconcile/failed/
```

Jede Markierungsdatei ist nach einer Repository-GUID benannt. Ordnen Sie sie mit `rdc repo list` einem Namen zu. Nach dem Beheben der Ursache folgt der nächste Versuch innerhalb von 60 Minuten. Um es schon beim nächsten Timer-Lauf erneut zu versuchen, löschen Sie die Markierung und die gespeicherte Wartezeit:

```bash
rm /var/lib/rediacc/reconcile/failed/<guid> /var/lib/rediacc/reconcile/<guid>.json
```

## Verwandte Themen

- [Dienste: Autostart beim Booten](/de/docs/services-autostart)
- [Backup & Wiederherstellung](/de/docs/backup-restore)
