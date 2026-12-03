---
title: Speicher und Verschlüsselung
description: Wie Repositories mit LUKS verschlüsselt werden, die zwei Datastore-Backends und Kubernetes-Repositories
category: Concepts
tags:
  - repositories
  - storage
subcategory: architecture
order: 0.1
language: de
sourceHash: "ba59d5b5e6625120"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# Speicher und Verschlüsselung

Repositories sind LUKS-verschlüsselte Disk-Images in einem Datastore pro Maschine. Diese Seite behandelt das Verschlüsselungsmodell, die zwei Datastore-Backends und Kubernetes-Repositories. Den Gesamtentwurf beschreibt die [Architektur](/de/docs/architecture).

## LUKS-Verschlüsselung

Repositories liegen im Datastore des Servers (Standard `/mnt/rediacc`). Jedes Repository:

1. Hat eine zufällig erzeugte Verschlüsselungs-Passphrase, das sogenannte Credential.
2. Ist eine einzelne Image-Datei, `{datastore}/repos/{guid}.img`.
3. Wird beim Zugriff mit `cryptsetup` geöffnet.

Das Credential liegt in der CLI-Config und **nie** auf dem Server, ohne es sind die Daten also nicht lesbar. Bei aktiviertem Autostart bleibt eine zweite Schlüsseldatei auf dem Server, damit das Repository beim Booten eingebunden wird.

## Speicher-Backends

Das Backend wird einmal bei `datastore init` gewählt.

| Backend | Wo die Bytes liegen | Wie ein Fork funktioniert |
|---|---|---|
| **Local** (Standard) | Ein Loop-basiertes BTRFS-Dateisystem auf der Platte der Maschine, mit LUKS-Images darin | Ein einzelnes `cp --reflink=always` |
| **Ceph RBD** | Ein RBD-Image eines externen Ceph-Clusters mit einfachem BTRFS darauf | RBD-Snapshot, Protect und Clone |

Beide Backends bieten dasselbe Repository-Modell, daher verhalten sich `repo`-Befehle, Backups und Forks identisch. Bei Ceph wird LUKS auf der Datastore-Ebene nicht verwendet, und die Isolation pro Mandant stammt aus RADOS-Namespaces. Wie Sie jedes Backend initialisieren, steht unter [Maschineneinrichtung](/de/docs/setup), die Datastore-Befehle in der [Server-Referenz](/de/docs/server-reference).

## Kubernetes-Repositories

Eine Maschine kann auch **Cluster** hosten. Der Cluster ist der Container, und ein Kubernetes-Repo ist ein Namespace darin.

- Der Cluster-Zustand jedes Knotens liegt in einer Copy-on-Write-Image-Datei, sodass sich ein Cluster als Satz von Images forken und migrieren lässt.
- Ein Kubernetes-Repo ist der Namespace `<repo>` samt seinen Volumes. Persistente Volumes sind eigene Copy-on-Write-Einheiten, wodurch Forks pro Repo unabhängig bleiben.
- `KUBECONFIG` wird so injiziert, wie `DOCKER_HOST` bei Docker-Repositories.

`rdc cluster fork` klont einen ganzen Cluster samt Daten, und `rdc cluster migrate` verschiebt ihn mit kurzer Umschaltzeit auf eine andere Maschine oder in ein anderes Rechenzentrum. Modell, Befehle und gemessene Umschaltzeiten stehen unter [Kubernetes](/de/docs/kubernetes).

## Verwandte Themen

- [Architektur](/de/docs/architecture)
- [Maschineneinrichtung](/de/docs/setup)
- [Kubernetes](/de/docs/kubernetes)
