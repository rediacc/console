---
title: "Autostart beim Booten"
description: "Repositories einbinden und ihre Dienste automatisch starten, wenn eine Maschine bootet."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.4
language: de
sourceHash: "9bc1fad33a3b86cb"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Autostart beim Booten

Ohne Autostart müssen Repositories nach einem Neustart der Maschine von Hand eingebunden und gestartet werden. Mit aktiviertem Autostart bindet die Maschine das Repository beim Booten ein, startet seinen Docker-Daemon und führt `up()` aus. Beim Herunterfahren führt sie `down()` aus, stoppt die Daemons und schließt die verschlüsselten Volumes.

Das Aktivieren von Autostart legt eine Schlüsseldatei für das Repository auf der Platte der Maschine ab. Jeder mit Root-Zugriff auf die Maschine kann das Repository danach ohne den Datenträgerschlüssel einbinden. Wägen Sie das zuerst gegen das Bedrohungsmodell ab.

## Aktivieren und deaktivieren

```bash
rdc repo admin autostart enable my-app    # asks for the disk key
rdc repo admin autostart enable           # every repository
rdc repo admin autostart disable my-app   # removes the key file
rdc repo admin autostart list -m server-1
```

Der Datenträgerschlüssel funktioniert weiter, solange Autostart an ist. Das Deaktivieren entfernt den gespeicherten Schlüssel.

## Nach einer Übertragung zwischen Maschinen

Nach `repo push`, `repo pull` oder einer Migration passt die Schlüsseldatei auf der neuen Maschine nicht mehr. Ist Autostart aktiviert, erkennt `rdc repo up` das und erzeugt die Schlüsseldatei neu, wobei `Refreshing keyfile credential for <guid>` ausgegeben wird. Der Datenträgerschlüssel wird nie geändert. Ist Autostart aus, wird die Prüfung übersprungen, und ein Fehler blockiert das Deployment nicht.

## Wiederherstellung nach dem Booten

Ein periodischer Reconciler stellt Repositories wieder her, die nach dem Booten ausfallen. Siehe [Autostart und Wiederherstellung](/de/docs/autostart-recovery).

## Verwandte Themen

- [Dienste](/de/docs/services)
- [Autostart und Wiederherstellung](/de/docs/autostart-recovery)
- [Repositories](/de/docs/repositories)
