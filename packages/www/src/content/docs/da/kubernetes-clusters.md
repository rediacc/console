---
title: "Kubernetes-klynger"
description: "Deklarer, klargør, skaler, tag snapshots af og fjern klynger med rdc cluster."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 6.4
language: da
sourceHash: "cb5828c9e951fc17"
---

# Kubernetes-klynger

En klynge er et navngivet sæt nodepuljer på et privat netværk. Den deklareres først i konfigurationen og klargøres bagefter. Denne side handler om kommandoerne til klyngens livscyklus. Modellen og forks er beskrevet i [Kubernetes](/da/docs/kubernetes).

## Opret en klynge

1. Deklarer klyngen og dens puljer. Der klargøres ikke noget endnu:

   ```bash
   rdc cluster create prod --declare-only \
     --provider my-linode \
     --pool ceph:ceph:3 \
     --pool k8s:k8s-server:1 \
     --pool workers:k8s-agent:2
   ```

   En puljespecifikation er `name:role:count[:size]`. Rollerne er `ceph`, `k8s-server`, `k8s-agent` og `hyperconverged`. En klynge har én styringsserver: af flere angivne installeres kun den første. Hyperkonvergerede noder kører både lagring og Kubernetes og skal vælges udtrykkeligt, fordi de to konkurrerer om hukommelsen.

2. Klargør maskinerne, opsæt Rediacc-agenten på hver af dem, og installer komponenterne, Ceph først:

   ```bash
   rdc cluster create prod
   ```

Cloududbydere klargør gennem OpenTofu, på samme måde som `rdc machine provision`. `--provider kvm` opretter en lokal testklynge (se [Eksperimentelle VM'er](/da/docs/experimental-vms)).

## Undersøg og ændr en klynge

```bash
rdc cluster status                          # all clusters
rdc cluster status prod                     # one cluster's configuration
rdc cluster scale prod --pool workers --count 5 # add or remove machines
rdc cluster join <machine> --cluster prod   # adopt an existing machine as an agent node
rdc cluster evict <machine>                 # drain and remove a node
rdc cluster destroy prod                    # tear down members and remove from the config
```

`k8s-agent`-puljer skaleres på stedet. At udvide en pulje på denne måde virker indtil videre kun med `--provider kvm`. Hos en cloududbyder skal du først oprette maskinen og tilføje den med `rdc cluster join`. En `ceph`-pulje udvides direkte med cephadm.

## Hent en kubeconfig

```bash
rdc cluster kubeconfig prod
```

Kubeconfig-filen hentes over SSH efter behov og caches lokalt med rettigheder kun for ejeren. Den gemmes aldrig i konfigurationsfilen.

## Tag et snapshot af en klynge

```bash
rdc cluster snapshot create prod --snapshot before-upgrade
rdc cluster snapshot list prod
```

Snapshottet omfatter alle Ceph-baserede datastores på samme tidspunkt og stopper ingenting. Det er crash-konsistent: synkroniser først en bestemt skrivning, hvis den skal med. Datastores på den lokale backend vises som ikke omfattet af snapshottet.

## Relateret

- [Kubernetes](/da/docs/kubernetes)
- [Kubernetes-platformen](/da/docs/kubernetes-platform)
- [Opsætning af maskiner](/da/docs/setup)
