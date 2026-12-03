---
title: "Server-Referenz: Speicher"
description: "Datastore-Backends auf einem Server: lokales BTRFS oder Ceph RBD, wie Forks bei jedem funktionieren, und renet kube für Cluster-Nodes."
category: "Concepts"
tags:
  - operations
  - storage
subcategory: architecture
order: 3.2
language: de
sourceHash: "ea0b21e091249d17"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Server-Referenz: Speicher

Ein Datastore hält die Repositories einer Maschine. Er ist entweder lokal, ein BTRFS-Dateisystem auf der Platte der Maschine und der Standard, oder wird über ein RBD-Image von einem externen Ceph-Cluster getragen. Das Backend wird bei der Initialisierung des Datastores gewählt. Repository-Befehle verhalten sich bei beiden gleich. Einen Überblick über die Befehle bietet die [Server-Referenz: Befehle](/de/docs/server-reference-commands).

## Einen Datastore initialisieren

```bash
# Local backend (default)
renet datastore init --size 50G

# Ceph backend: BTRFS on an RBD image from an external Ceph cluster
renet datastore init --backend ceph --pool rbd --image {name} --cluster ceph
```

## Wie sich Forks unterscheiden

- **Local:** Ein Fork ist ein BTRFS-Reflink des Repository-Images.
- **Ceph:** Ein Fork ist ein RBD-Snapshot, geschützt und geklont. Legen Sie einen auf Datastore-Ebene an mit `renet datastore fork --parent {image} --tag {tag}`.

Beide sind Copy-on-Write und unabhängig von der Datenmenge in konstanter Zeit. Das Modell beschreibt die [Architektur](/de/docs/architecture).

Beim Ceph-Backend gibt es keine Verschlüsselungsschicht pro Image, daher folgt der Speicher der Nodes dem Tuning der Ceph-Daemons. Ein zweiter Client kann dasselbe Image schreibgeschützt mit einem lokalen Copy-on-Write-Overlay abbilden, was zu Scale-out mit überwiegend Lesezugriffen passt.

## Ceph-Pakete unter openSUSE Leap

Unter openSUSE Leap 16.0 installiert `renet ceph install` einen festgelegten Build von `ceph-common` und `cephadm` aus dem Upstream-OBS-Repository. OBS behält nur seinen jüngsten Build, sodass der festgelegte verschwindet, wenn OBS neu baut. Um aus einer Kopie zu installieren, tragen Sie eine URL in die erste Zeile von `/etc/rediacc/ceph-zypper-mirror` ein:

```bash
echo 'https://mirror.example.com/ceph-squid/16.0/' | sudo tee /etc/rediacc/ceph-zypper-mirror
```

Der Mirror muss das OBS-Repository unverändert bereitstellen, weil die Signaturprüfungen aktiv bleiben. Ein neu signiertes Repository wird abgelehnt. Die Umgebungsvariable `REDIACC_CEPH_ZYPPER_MIRROR` überschreibt die Datei, und ein ungültiger Wert wird mit einer Logzeile ignoriert.

## Cluster-Nodes

Auf einem Cluster-Node ist `renet kube` das Gegenstück zu `renet compose`. Es setzt `KUBECONFIG` und wendet Manifeste oder Helm-Charts aus dem `up()` eines Rediaccfiles an:

```bash
sudo renet kube apply -f manifests/      # apply into the repository's namespace
sudo renet kube -- get pods              # kubectl in the pinned namespace
```

Den Benutzer-Workflow beschreibt [Kubernetes](/de/docs/kubernetes), gesteuert über `rdc cluster` und die Repository-Befehle.

## Verwandte Themen

- [Server-Referenz](/de/docs/server-reference)
- [Kubernetes-Plattform](/de/docs/kubernetes-platform)
- [Maschineneinrichtung](/de/docs/setup)
