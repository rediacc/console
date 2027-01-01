---
title: "Server-Referenz: Speicher"
description: "Datastore-Backends auf einem Server: lokale Platte oder Ceph, was Forks bei jedem kosten, und der Deploy-Befehl für Cluster-Nodes."
category: "Concepts"
tags:
  - operations
  - storage
subcategory: architecture
order: 3.2
language: de
sourceHash: "fbbb0debae14fc8c"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Server-Referenz: Speicher

Ein Datastore hält die Repositories einer Maschine. Er ist entweder lokal, auf der eigenen Platte der Maschine und der Standard, oder wird von einem externen Ceph-Cluster getragen. Das Backend wird beim Anlegen des Datastores gewählt. Repository-Befehle verhalten sich bei beiden gleich. Einen Überblick über die Befehle bietet die [Server-Referenz: Befehle](/de/docs/server-reference-commands).

## Einen Datastore initialisieren

```bash
# Local backend (default)
rdc datastore create ds-server-1 -m server-1 --size 50G

# Ceph backend: the datastore lives on an image in an external Ceph cluster
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image {name} --size 50G
```

Optionen sowie die Befehle zum Verschieben und Stilllegen stehen unter [Datastores](/de/docs/setup-datastore).

## Wie sich Forks unterscheiden

- **Local:** Jedes Repository wird einzeln mit `rdc repo fork` geforkt.
- **Ceph:** Repositories werden auf dieselbe Weise geforkt, und zusätzlich lässt sich ein ganzer Datastore auf einmal forken mit `rdc datastore fork {datastore} --tag {tag}`.

Bei beiden teilt ein Fork unveränderte Daten mit seiner Quelle, ist daher unabhängig von der Größe in Sekunden bereit und belegt zusätzlichen Platz erst, wenn er sich ändert. Das Modell beschreibt die [Architektur](/de/docs/architecture).

In beiden Backends ist jedes Repository mit einem eigenen Schlüssel verschlüsselt. Das Ceph-Volume darunter wird nicht ein zweites Mal verschlüsselt. Der Arbeitsspeicher der Nodes folgt beim Ceph-Backend dem eigenen Tuning des Ceph-Clusters. Eine zweite Maschine kann denselben Datastore schreibgeschützt einbinden, was zu Scale-out mit überwiegend Lesezugriffen passt.

## Ceph-Pakete unter openSUSE Leap

Unter openSUSE Leap 16.0 installiert Rediacc einen festgelegten Build von `ceph-common` und `cephadm` aus dem Upstream-OBS-Repository. OBS behält nur seinen jüngsten Build, sodass der festgelegte verschwindet, wenn OBS neu baut. Um aus einer Kopie zu installieren, tragen Sie eine URL in die erste Zeile von `/etc/rediacc/ceph-zypper-mirror` ein:

```bash
echo 'https://mirror.example.com/ceph-squid/16.0/' | sudo tee /etc/rediacc/ceph-zypper-mirror
```

Der Mirror muss das OBS-Repository unverändert bereitstellen, weil die Signaturprüfungen aktiv bleiben. Ein neu signiertes Repository wird abgelehnt. Die Umgebungsvariable `REDIACC_CEPH_ZYPPER_MIRROR` überschreibt die Datei, und ein ungültiger Wert wird mit einer Logzeile ignoriert.

## Cluster-Nodes

Auf einem Cluster-Node muss nichts eingetippt werden. `rdc repo up` wendet die Dateien im Ordner `manifests/` des Repositorys auf dessen Namespace an. Um `kubectl` zu verwenden, führen Sie es auf der Workstation mit der Kubeconfig des Clusters aus:

```bash
rdc cluster kubeconfig prod          # prints an export line for KUBECONFIG; run that line
kubectl get pods --namespace orders    # the namespace has the name of the repository
```

Den Benutzer-Workflow beschreibt [Kubernetes](/de/docs/kubernetes), gesteuert über `rdc cluster` und die Repository-Befehle.

## Verwandte Themen

- [Server-Referenz](/de/docs/server-reference)
- [Kubernetes-Plattform](/de/docs/kubernetes-platform)
- [Maschineneinrichtung](/de/docs/setup)
