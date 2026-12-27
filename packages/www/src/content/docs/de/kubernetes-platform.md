---
title: "Kubernetes-Plattform"
description: "Speicher, unterstützte Distributionen, Image-Registry, Dienst-URLs und mitgelieferte Software von Drittanbietern für Rediacc-Cluster."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 6.5
language: de
sourceHash: "32691f792ec7f091"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Kubernetes-Plattform

Diese Seite beschreibt, was ein Rediacc-Cluster unterhalb der Workloads bereitstellt: Speicher, die Kubernetes-Distribution, Image-Pulls und Dienst-URLs. Befehle stehen unter [Kubernetes](/de/docs/kubernetes) und [Kubernetes-Cluster](/de/docs/kubernetes-clusters).

## Speicher

Die persistenten Volumes jedes Repositorys werden unabhängig von den anderen geforkt, und ein Fork teilt unveränderte Daten mit seiner Quelle, sodass er in Sekunden bereit ist. Es gibt zwei Backends:

- **Ceph.** Volumes sind Ceph-Block-Images. Rediacc stellt den Ceph-Pool außerhalb von Kubernetes bereit, und jeder Cluster und jeder Fork erhält zur Isolation einen eigenen Namespace. Ceph trägt auch einfache Docker-Repositories.
- **Local.** Ohne Ceph liegt jedes Volume im Datastore der Maschine.

Die Datastore-Befehle stehen in der [Server-Referenz](/de/docs/server-reference-storage).

## Distribution

| Distribution | Status |
|---|---|
| k3s | Standard, eingebettet und von Rediacc installiert. Das mitgelieferte Traefik und der Load Balancer sind zugunsten des Rediacc-Proxys deaktiviert. |
| Extern | Eine kubeconfig mitbringen. Zustandsprüfungen und der Zugriff per kubeconfig funktionieren, und Lifecycle-Befehle melden, dass sie nicht zutreffen. |

Cluster-Fork und -Migration lehnen es mit einem klaren Fehler ab, auf einer Distribution zu laufen, die ihren Zustand nicht einbetten kann.

## Image-Registry

Ein optionaler Pull-Through-Cache auf den Control-Nodes vermeidet Rate-Limits und abgelehnte Pulls der Upstream-Registries. Er cacht docker.io, ghcr.io und quay.io. Ein Peer-to-Peer-Mirror lässt Nodes bereits gezogene Images teilen und wird mit `rdc cluster create --embedded-registry` aktiviert. Die Registry ist nur ein Cache, und Forks und Verschiebungen tragen die Images mit, die der Cluster bereits hält.

## Dienst-URLs

Die URLs von Kubernetes-Repositories setzen den Namespace in das äußerste linke Label und den Cluster in das zweite:

```
{service}--{repo}.{cluster}.{machine}.{base}          repository
{service}--{repo}-{tag}.{cluster}.{machine}.{base}    fork
```

Mit einem Cloudflare-Token decken ein Wildcard-Zertifikat und ein DNS-Eintrag den Cluster ab. Namespaces und Forks erben das Wildcard-Zertifikat und den DNS-Eintrag des Originals, sodass Fork-URLs sofort aktiv sind. Ohne Token erhält jede Adresse [ein eigenes Zertifikat](/de/docs/networking-tls). Der Router erkennt Dienste mit `rediacc.*`-Werten als Annotation, dem Kubernetes-Gegenstück zu Docker-Labels. Siehe [Netzwerk](/de/docs/networking).

## Software von Drittanbietern

Rediacc liefert mehrere Binärdateien von Drittanbietern aus, darunter k3s. Geben Sie deren Versionen, Lizenzen und Quell-URLs aus:

```bash
rdc legal credits
rdc legal credits --licenses    # full license texts
```

## Verwandte Themen

- [Kubernetes](/de/docs/kubernetes)
- [Kubernetes-Cluster](/de/docs/kubernetes-clusters)
- [Architektur](/de/docs/architecture)
