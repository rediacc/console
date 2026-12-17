---
title: "Kubernetes-Cluster"
description: "Cluster mit rdc cluster deklarieren, bereitstellen, skalieren, per Snapshot sichern und entfernen."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 6.4
language: de
sourceHash: "155c44d3026e15c4"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Kubernetes-Cluster

Ein Cluster ist ein benannter Satz von Node-Pools in einem privaten Netzwerk. Er wird zuerst in der Config deklariert und danach bereitgestellt. Diese Seite behandelt die Lifecycle-Befehle. Zum Modell und zu Forks siehe [Kubernetes](/de/docs/kubernetes).

## Einen Cluster anlegen

1. Deklarieren Sie den Cluster und seine Pools. Es wird noch nichts bereitgestellt:

   ```bash
   rdc cluster create prod --declare-only \
     --provider my-linode \
     --pool ceph:ceph:3 \
     --pool k8s:k8s-server:3
   ```

   Eine Pool-Angabe lautet `name:role:count[:size]`. Rollen sind `ceph`, `k8s-server`, `k8s-agent` und `hyperconverged`. Hyperconverged-Nodes betreiben Storage und Kubernetes zusammen und sind eine ausdrückliche Entscheidung, da beide um Arbeitsspeicher konkurrieren.

2. Stellen Sie die Maschinen bereit, richten Sie den Rediacc-Agenten auf jeder ein und installieren Sie die Komponenten, zuerst Ceph:

   ```bash
   rdc cluster create prod
   ```

Cloud-Anbieter stellen über OpenTofu bereit, wie es `rdc machine provision` tut. `--provider kvm` legt einen lokalen Testcluster an (siehe [Experimentelle VMs](/de/docs/experimental-vms)).

## Einen Cluster prüfen und ändern

```bash
rdc cluster status                          # all clusters
rdc cluster status prod                     # one cluster's configuration
rdc cluster scale prod --pool k8s --count 5 # add or remove machines
rdc cluster join <machine> --cluster prod   # adopt an existing machine as an agent node
rdc cluster evict <machine>                 # drain and remove a node
rdc cluster destroy prod                    # tear down members and remove from the config
```

`k8s-agent`-Pools skalieren an Ort und Stelle. Einen `ceph`-Pool vergrößern Sie direkt mit cephadm.

## Eine kubeconfig abrufen

```bash
rdc cluster kubeconfig prod
```

Die kubeconfig wird bei Bedarf über SSH abgerufen und lokal mit Rechten nur für den Eigentümer zwischengespeichert. Sie wird nie in der Config-Datei gespeichert.

## Einen Cluster per Snapshot sichern

```bash
rdc cluster snapshot create prod --snapshot before-upgrade
rdc cluster snapshot list prod
```

Der Snapshot deckt jeden Ceph-gestützten Datastore zu einem Zeitpunkt ab und stoppt nichts. Er ist absturzkonsistent: Synchronisieren Sie einen bestimmten Schreibvorgang zuerst, wenn er enthalten sein muss. Datastores im lokalen Backend werden als außerhalb des Snapshots aufgeführt.

## Verwandte Themen

- [Kubernetes](/de/docs/kubernetes)
- [Kubernetes-Plattform](/de/docs/kubernetes-platform)
- [Maschineneinrichtung](/de/docs/setup)
