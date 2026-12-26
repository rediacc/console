---
title: Speicher und Verschlüsselung
description: Wie Repositories im Ruhezustand mit einem Schlüssel verschlüsselt werden, der in der Config des Kunden aufbewahrt wird, die zwei Datastore-Backends und Kubernetes-Repositories
category: Concepts
tags:
  - repositories
  - storage
subcategory: architecture
order: 0.1
language: de
sourceHash: "f5d9b49f65289ae0"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

# Speicher und Verschlüsselung

In beiden Speicher-Backends wird jedes Repository im Ruhezustand mit einem eigenen Schlüssel verschlüsselt, und der Schlüssel wird in der Config des Kunden aufbewahrt. Repositories liegen in einem Datastore pro Maschine. Diese Seite behandelt, was die Verschlüsselung schützt, die zwei Datastore-Backends und Kubernetes-Repositories. Den Gesamtentwurf beschreibt die [Architektur](/de/docs/architecture).

Repositories liegen im Datastore des Servers (Standard `/mnt/rediacc`). Jedes Repository:

1. Hat eine zufällig erzeugte Passphrase, den sogenannten Datenträgerschlüssel.
2. Ist als Ganzes verschlüsselt: Anwendungsdaten, Docker-Images und Volumes gleichermaßen.
3. Wird nur entsperrt, solange es eingebunden ist, und nur mit seinem Datenträgerschlüssel.

Der Datenträgerschlüssel liegt in der CLI-Config und **nie** auf dem Server. Solange die App gestoppt und gesperrt ist, kann also niemand die Daten ohne ihn lesen, nicht einmal mit Root-Zugriff auf den Server oder mit einer Kopie seiner Platten. Während die App läuft, kann das eine Person mit Root-Zugriff auf den Server. Bei aktiviertem Autostart bleibt ein zweiter Schlüssel auf dem Server, damit das Repository beim Booten eingebunden wird. Siehe [Autostart](/de/docs/services-autostart).

## Speicher-Backends

Das Backend wird einmal gewählt, wenn der Datastore angelegt wird.

| Backend | Wo die Daten liegen | Forks |
|---|---|---|
| **Local** (Standard) | Ein Datastore auf der eigenen Platte der Maschine | In Sekunden bereit, unabhängig von der Größe, zusätzlicher Speicherplatz nur, soweit sich der Fork ändert |
| **Ceph RBD** | Ein Image auf einem externen Ceph-Cluster | Ebenso, und mit `rdc datastore fork` lässt sich ein ganzer Datastore auf einmal forken |

Beide Backends bieten dasselbe Repository-Modell, daher verhalten sich `repo`-Befehle, Backups und Forks identisch. Bei Ceph sind Mandanten innerhalb des Ceph-Clusters voneinander isoliert. Jedes Repository ist in beiden Backends mit einem eigenen Schlüssel verschlüsselt. Das Ceph-Volume darunter wird nicht ein zweites Mal verschlüsselt. Wie Sie jedes Backend initialisieren, steht unter [Maschineneinrichtung](/de/docs/setup), die Datastore-Befehle in der [Server-Referenz](/de/docs/server-reference).

## Kubernetes-Repositories

Eine Maschine kann auch **Cluster** hosten. Der Cluster ist der Container, und ein Kubernetes-Repo ist ein Namespace darin.

- Ein Cluster lässt sich samt Zustand und Daten als eine Einheit forken und migrieren.
- Ein Kubernetes-Repo ist der Namespace `<repo>` samt seinen Volumes. Die persistenten Volumes jedes Repos werden unabhängig von den anderen geforkt.
- `KUBECONFIG` wird so injiziert, wie `DOCKER_HOST` bei Docker-Repositories.

`rdc cluster fork` klont einen ganzen Cluster samt Daten, und `rdc cluster migrate` verschiebt ihn mit kurzer Umschaltzeit auf eine andere Maschine im selben Ceph-Speicher. Modell, Befehle und gemessene Umschaltzeiten stehen unter [Kubernetes](/de/docs/kubernetes).

## Verwandte Themen

- [Architektur](/de/docs/architecture)
- [Maschineneinrichtung](/de/docs/setup)
- [Kubernetes](/de/docs/kubernetes)
