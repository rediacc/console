---
title: "Clustere Kubernetes"
description: "Declarați, provizionați, scalați și eliminați clustere și faceți instantanee ale lor cu rdc cluster."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 6.4
language: ro
sourceHash: "cb5828c9e951fc17"
---

# Clustere Kubernetes

Un cluster este un ansamblu de grupuri de noduri care are un nume și se află într-o rețea privată. Mai întâi este declarat în configurație, apoi este provizionat. Această pagină prezintă comenzile pentru ciclul de viață. Pentru model și forkuri, vedeți [Kubernetes](/ro/docs/kubernetes).

## Crearea unui cluster

1. Declarați clusterul și grupurile lui. Încă nu se provizionează nimic:

   ```bash
   rdc cluster create prod --declare-only \
     --provider my-linode \
     --pool ceph:ceph:3 \
     --pool k8s:k8s-server:1 \
     --pool workers:k8s-agent:2
   ```

   Specificația unui grup este `name:role:count[:size]`. Rolurile sunt `ceph`, `k8s-server`, `k8s-agent` și `hyperconverged`. Un cluster are un singur server de control: dintre cele declarate, se instalează doar primul. Nodurile hiperconvergente rulează împreună stocarea și Kubernetes și trebuie cerute explicit, pentru că cele două concurează pentru memorie.

2. Provizionați sistemele, configurați pe fiecare agentul Rediacc și instalați componentele, mai întâi Ceph:

   ```bash
   rdc cluster create prod
   ```

Furnizorii de cloud provizionează prin OpenTofu, la fel ca `rdc machine provision`. `--provider kvm` creează un cluster local de test (vedeți [Mașini virtuale experimentale](/ro/docs/experimental-vms)).

## Verificarea și modificarea unui cluster

```bash
rdc cluster status                          # all clusters
rdc cluster status prod                     # one cluster's configuration
rdc cluster scale prod --pool workers --count 5 # add or remove machines
rdc cluster join <machine> --cluster prod   # adopt an existing machine as an agent node
rdc cluster evict <machine>                 # drain and remove a node
rdc cluster destroy prod                    # tear down members and remove from the config
```

Grupurile `k8s-agent` se scalează pe loc. Mărirea unui grup în acest mod funcționează deocamdată doar cu `--provider kvm`. La un furnizor cloud, creați mai întâi mașina și adăugați-o cu `rdc cluster join`. Un grup `ceph` se mărește direct cu cephadm.

## Obținerea unui kubeconfig

```bash
rdc cluster kubeconfig prod
```

Kubeconfig-ul este preluat prin SSH la cerere și păstrat local, cu permisiuni numai pentru proprietar. Nu este salvat niciodată în fișierul de configurație.

## Instantaneu al unui cluster

```bash
rdc cluster snapshot create prod --snapshot before-upgrade
rdc cluster snapshot list prod
```

Instantaneul cuprinde, în același moment, toate datastore-urile bazate pe Ceph și nu oprește nimic. Este consistent ca după o pană de curent (crash-consistent): dacă o anumită scriere trebuie inclusă, sincronizați-o mai întâi. Datastore-urile de pe backendul local sunt listate ca rămase în afara instantaneului.

## Pagini conexe

- [Kubernetes](/ro/docs/kubernetes)
- [Platforma Kubernetes](/ro/docs/kubernetes-platform)
- [Configurarea sistemului](/ro/docs/setup)
