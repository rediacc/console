---
title: "Datastores"
description: "Den Speicherpool, der verschlüsselte Repositories hält, dimensionieren, vergrößern und ein Backend dafür wählen."
category: "Guides"
tags:
  - getting-started
  - storage
subcategory: setup
order: 3.1
language: de
sourceHash: "52f6f62f6b96fb4b"
sourceCommit: "ec7f8614b5825d019205c042b202b82f0afe8a79"
---

# Datastores

Ein Datastore ist der Speicherpool auf einer Maschine, der Repository-Images hält. `rdc machine setup` legt standardmäßig einen lokalen Datastore an: ein dateibasiertes BTRFS-Dateisystem auf der eigenen Platte des Servers. Dieses Backend passt zu fast jeder Bereitstellung auf einer einzelnen Maschine und braucht nichts außer dem Server.

## Den Datastore dimensionieren

`--datastore-size` bei `rdc machine setup` nimmt einen Prozentsatz der verfügbaren Platte (`95%`, der Standard) oder eine absolute Größe wie `50G` oder `1T`. Repositories werden beim `repo create` getrennt dimensioniert und können im Betrieb wachsen, eine Überdimensionierung ist daher unnötig.

Prüfen Sie den freien Platz auf einer Maschine:

```bash
rdc machine status server-1 --system
```

## Einen Datastore vergrößern

Ändern Sie die Größe online und nennen Sie den Datastore, den `rdc datastore list` ausgibt:

```bash
rdc datastore resize ds-server-1 --size 200G
```

Repository-Volumes im Datastore werden getrennt mit `rdc repo expand` (laufend) oder `rdc repo resize` (gestoppt) vergrößert.

## Ceph für gemeinsamen Speicher nutzen

Für gemeinsamen oder Scale-out-Speicher legen Sie den Datastore stattdessen auf einem externen Ceph-Cluster an. Der Datastore liegt auf einem RBD-Image mit BTRFS darauf, und Forks nutzen RBD-Copy-on-Write-Klone statt BTRFS-Reflinks.

```bash
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image datastore-server1 --size 100G
```

| Option | Beschreibung |
|--------|-------------|
| `--backend <type>` | `local` (dateibasiert, bleibt auf der Maschine) oder `rbd` (Ceph, zwischen Maschinen verschiebbar) |
| `--pool <name>` | Ceph-Pool, standardmäßig `rbd` |
| `--image <name>` | Name des RBD-Images, standardmäßig der Datastore-Name |
| `--cluster <name>` | Den Datastore an einen Kubernetes-Cluster binden, er hält dann nur Kubernetes-Repositories |

Die Config speichert nur die Namen von Pool und Image. Ceph-Keyrings bleiben auf den Maschinen.

## Ein Repository in einem benannten Datastore anlegen

```bash
rdc repo create my-app -m server-1 --datastore ds-server-1 --size 10G
```

## Einen Datastore verschieben oder außer Betrieb nehmen

| Aufgabe | Befehl |
|------|---------|
| Zustand anzeigen | `rdc datastore status <datastore>` |
| An eine andere Maschine anhängen | `rdc datastore attach <datastore> --to <machine>` |
| Von seiner Maschine lösen | `rdc datastore detach <datastore>` |
| Einen Datastore forken | `rdc datastore fork <datastore> --tag <tag>` |
| Löschen | `rdc datastore delete <datastore>` |

## Verwandte Themen

- [Maschineneinrichtung](/de/docs/setup) für den Start mit drei Befehlen
- [Architektur](/de/docs/architecture) zum Vergleich der beiden Backends
- [Kubernetes](/de/docs/kubernetes) für Cluster und persistente Volumes
- [Repositories](/de/docs/repositories) zum Anlegen und Ändern der Größe von Repositories
