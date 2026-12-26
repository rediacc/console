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
sourceHash: "b56c2d2afe204f83"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
---

# Datastores

Ein Datastore ist der Speicherpool auf einer Maschine, der ihre verschlüsselten Repositories hält. `rdc machine setup` legt standardmäßig einen lokalen Datastore auf der eigenen Platte des Servers an. Dieses Backend passt zu fast jeder Bereitstellung auf einer einzelnen Maschine und braucht nichts außer dem Server.

## Den Datastore dimensionieren

`--datastore-size` bei `rdc machine setup` nimmt einen Prozentsatz der verfügbaren Platte (`95%`, der Standard) oder eine absolute Größe wie `50G` oder `1T`. Repositories werden beim `repo create` getrennt dimensioniert und können im Betrieb wachsen, eine Überdimensionierung ist daher unnötig.

Prüfen Sie den freien Platz auf einer Maschine:

```bash
rdc machine status server-1 --system
```

## Einen Datastore vergrößern

Ein zusätzlicher lokaler Datastore, also einer, den `rdc datastore list` ausgibt, wird offline in der Größe geändert. Stoppen Sie seine Repositories, lösen Sie ihn, ändern Sie die Größe und hängen Sie ihn wieder an:

```bash
rdc datastore detach ds-server-1
rdc datastore resize ds-server-1 --size 200G
rdc datastore attach ds-server-1 --to server-1
```

Wird eine Größenänderung unterbrochen, führen Sie denselben Befehl erneut aus. Er schließt ab, was noch offen ist.

Ein Datastore auf Ceph kann nur wachsen, und er wächst, während er angehängt ist. Führen Sie dies auf der Maschine aus, die ihn hält:

```bash
sudo renet datastore expand --name ds-server-1 --size 200G
```

Der Datastore, den `rdc machine setup` anlegt, steht nicht in dieser Liste. Erweitern Sie ihn im laufenden Betrieb, direkt auf der Maschine:

```bash
sudo renet datastore expand --path /mnt/rediacc --size 200G
```

Repository-Volumes im Datastore werden getrennt mit `rdc repo expand` (laufend) oder `rdc repo resize` (gestoppt) vergrößert.

## Ceph für gemeinsamen Speicher nutzen

Für gemeinsamen oder Scale-out-Speicher legen Sie den Datastore stattdessen auf einem externen Ceph-Cluster an. Der Datastore liegt auf einem Ceph-Block-Image (RBD), kann zwischen Maschinen wandern, und Forks sind darauf genauso schnell wie auf einem lokalen Datastore.

```bash
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image datastore-server1 --size 100G
```

| Option | Beschreibung |
|--------|-------------|
| `--backend <type>` | `local` (auf der eigenen Platte der Maschine, bleibt auf der Maschine) oder `rbd` (Ceph, zwischen Maschinen verschiebbar) |
| `--pool <name>` | Ceph-Pool, standardmäßig `rbd` |
| `--image <name>` | Name des RBD-Images, standardmäßig der Datastore-Name |
| `--cluster <name>` | Den Datastore an einen Kubernetes-Cluster binden, er hält dann nur Kubernetes-Repositories |

Die Config speichert nur die Namen von Pool und Image. Ceph-Keyrings bleiben auf den Maschinen.

## Ein Repository in einem benannten Datastore anlegen

```bash
rdc repo create my-app --datastore ds-server-1 --size 10G
```

## Einen Datastore verschieben oder außer Betrieb nehmen

| Aufgabe | Befehl |
|------|---------|
| Zustand anzeigen | `rdc datastore status <datastore>` |
| An eine andere Maschine anhängen | `rdc datastore attach <datastore> --to <machine>` |
| Von einer Maschine übernehmen, die nicht mehr da ist | `rdc datastore attach <datastore> --to <machine> --force` |
| Von seiner Maschine lösen | `rdc datastore detach <datastore>` |
| Einen Datastore forken | `rdc datastore fork <datastore> --tag <tag>` |
| Löschen | `rdc datastore delete <datastore>` |

Ein Datastore auf Ceph gehört immer nur einer Maschine. `--force` sperrt die alte Maschine aus, und wenn sie zurückkehrt, lässt sie den Datastore in Ruhe. Dafür braucht jede Maschine, die den Datastore nutzt, eine aktuelle Version: Aktualisieren Sie jede mit `rdc machine setup <machine>` und starten Sie sie einmal neu. Eine ältere Version weiß nicht, wem der Datastore gehört, und kann ihn ein zweites Mal einbinden, was die Daten zerstört. Sie nutzt außerdem eine einzige Ceph-Verbindung für alle ihre Datastores, sodass das Aussperren von einem auch die anderen stoppt.

Ist keine Maschine als Besitzer eingetragen, hat vielleicht eine ältere Version den Datastore zuletzt genutzt, und `--force` allein wird abgelehnt. Fügen Sie `--old-machine-is-gone` nur hinzu, wenn diese Maschine ausgeschaltet bleibt oder ihre alte Version nie wieder startet. Ein Fork lässt sich nicht von einer Maschine übernehmen, die nicht mehr da ist: Erstellen Sie einen neuen Fork von seinem Original.

Der Ceph-Schlüssel jeder Maschine braucht die Rechte `mon 'profile rbd'` und `osd 'profile rbd pool=<pool>'`. Mit einem engeren Schlüssel bleibt ein Datastore nach einem Neustart getrennt, und `--force` wird abgelehnt.

## Verwandte Themen

- [Maschineneinrichtung](/de/docs/setup) für den Start mit drei Befehlen
- [Architektur](/de/docs/architecture) zum Vergleich der beiden Backends
- [Kubernetes](/de/docs/kubernetes) für Cluster und persistente Volumes
- [Repositories](/de/docs/repositories) zum Anlegen und Ändern der Größe von Repositories
