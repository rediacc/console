---
title: "Kubernetes"
description: "Kubernetes mit demselben Repository-Modell wie Docker betreiben: Ein Repository ist ein Namespace, und ein laufender Cluster lässt sich samt Daten forken oder verschieben."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 6
language: de
sourceHash: "93422edf05f86ba9"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Kubernetes

Kubernetes-Cluster folgen demselben Modell wie Docker-Repositories. Ein Cluster ist ein benannter Satz von Maschinen, ein Repository ist ein Namespace darin, und Forks kopieren Daten sofort. Ein laufender Cluster lässt sich samt Daten forken oder mit kurzer Umschaltzeit auf eine andere Maschine im selben Ceph-Speicher verschieben. Die Workloads starten am Ziel neu, es handelt sich also um eine gemessene Umschaltung und nicht um null Ausfallzeit. Das Verschieben in einen Cluster auf einem anderen Ceph-Speicher ist experimentell: Der Befehl unterstützt es, aber es wurde nicht durchgängig erprobt.

Der Cluster betreibt [k3s](https://k3s.io/), das Rediacc installiert und verwaltet.

## Konzepte

| Konzept | Docker-Repository | Kubernetes-Repository |
|---|---|---|
| Laufzeit-Heimat | Isolierter Docker-Daemon | Namespace in einem Cluster |
| Umgebungsvariable | `DOCKER_HOST` | `KUBECONFIG` |
| Bereitgestellt durch | `renet compose` im Rediaccfile | Die Dateien in `manifests/`, angewendet von `rdc repo up` |
| Fork | Kopie des Repositorys | Kopie des Namespace und seiner Volumes |
| Kopie des ganzen Ortes | Nicht zutreffend | `rdc cluster fork`, `rdc cluster migrate` |

Cluster-Nodes werden als gewöhnliche Maschinen mit dem Namen `<cluster>-<pool>-<n>` registriert. Status- und Terminal-Befehle funktionieren unverändert darauf. Backups in einen Speicher umfassen nur Docker-Repositories: Repositories in einem Cluster sind nicht enthalten.

## Ein Repository in einem Cluster anlegen

Die Heimat des Repositorys bestimmt seine Laufzeit. Es gibt kein Typ-Flag.

```bash
rdc repo create orders -m server-1 --size 10G     # Docker repository on a machine
rdc repo create orders --datastore prod --size 10G  # Kubernetes repository: namespace "orders" in cluster "prod"
```

Die meisten Repository-Befehle akzeptieren ein Kubernetes-Repository und lösen dessen Platzierung selbst auf: `fork`, `push`, `pull`, `up`, `down`, `resize`, `sync` und die übrigen. Um `kubectl` direkt zu nutzen:

```bash
rdc cluster kubeconfig prod    # fetches and caches the kubeconfig, prints the KUBECONFIG export
```

## Auf einem Cluster bereitstellen

`rdc repo up` wendet jede Datei im Ordner `manifests/` des Repositorys auf dessen Namespace an und führt dann `up()` des Rediaccfiles aus. Unterordner werden nicht gelesen. Das Rediaccfile braucht keinen Befehl für die Manifeste:

```bash
up() { :; }
down() { :; }
```

`KUBECONFIG` ist in beiden Funktionen gesetzt, `DOCKER_HOST` nicht. Ein Rediaccfile, das `renet compose` enthält, wird auf einem Cluster abgelehnt, sodass ein Rediaccfile nicht zugleich eine Maschine und einen Cluster bedienen kann. Rediacc wandelt eine Compose-Datei nicht in Manifeste um.

## Ein Repository forken

```bash
rdc repo fork orders --tag joseph
```

Das legt den Namespace `orders-joseph` im selben Cluster an, kopiert jedes Volume und stellt die Workloads bereit. Mit einem Cloudflare-Token ist die Fork-URL sofort unter dem Wildcard-Zertifikat des Originals aktiv. Forks kopieren immer Daten und brauchen Sekunden, unabhängig von der Datenmenge. URLs beschreibt [Netzwerk](/de/docs/networking).

## Einen ganzen Cluster forken oder verschieben

Operationen auf ganze Cluster wirken auf den gesamten Ort mit allen seinen Repositories:

```bash
rdc cluster fork prod --to spare --tag staging   # clone onto another cluster's nodes, parent keeps running
rdc cluster migrate prod --to server-2           # stop, attach the volumes on server-2, start again
rdc cluster rehearse prod --on spare             # fork, bring up, check health, discard
```

Die Kopie ist absturzkonsistent, genau wie nach einem Aus- und Einschalten. Standardmäßig hält ein Cluster-Fork Schreibvorgänge in einem temporären Overlay (`--writes local`). Übergeben Sie `--writes ceph` für einen dauerhaften Klon. Das Ziel eines Forks muss ein anderer Cluster sein, da sich zwei Cluster keinen Host teilen können.

## Verwandte Themen

- [Kubernetes-Cluster](/de/docs/kubernetes-clusters): deklarieren, bereitstellen, skalieren und per Snapshot sichern
- [Kubernetes-Plattform](/de/docs/kubernetes-platform): Speicher, Distribution, Registry und URLs
- [Netzwerk](/de/docs/networking)
- [Architektur](/de/docs/architecture)
