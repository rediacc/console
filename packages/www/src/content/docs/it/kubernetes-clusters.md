---
title: "Cluster Kubernetes"
description: "Dichiara, effettua il provisioning, scala, crea snapshot e rimuovi cluster con rdc cluster."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 6.4
language: it
sourceHash: "cb5828c9e951fc17"
sourceCommit: "a1bc5dcac4aac75431173faecba0f9c5aa26b299"
---

# Cluster Kubernetes

Un cluster è un insieme con nome di pool di nodi su una rete privata. Viene dichiarato prima nella configurazione e poi sottoposto a provisioning. Questa pagina tratta i comandi del ciclo di vita. Per il modello e i fork, vedi [Kubernetes](/it/docs/kubernetes).

## Creare un cluster

1. Dichiara il cluster e i suoi pool. Non viene ancora eseguito alcun provisioning:

   ```bash
   rdc cluster create prod --declare-only \
     --provider my-linode \
     --pool ceph:ceph:3 \
     --pool k8s:k8s-server:1 \
     --pool workers:k8s-agent:2
   ```

   La specifica di un pool è `name:role:count[:size]`. Ruoli possibili: `ceph`, `k8s-server`, `k8s-agent` e `hyperconverged`. Un cluster ha un solo server di controllo: se ne sono dichiarati diversi, viene installato solo il primo. Un nodo hyperconverged esegue insieme storage e Kubernetes ed è una scelta esplicita, perché i due competono per la memoria.

2. Esegui il provisioning delle macchine, configura l'agente Rediacc su ciascuna e installa i componenti, prima Ceph:

   ```bash
   rdc cluster create prod
   ```

Un provider cloud esegue il provisioning tramite OpenTofu, come fa `rdc machine provision`. `--provider kvm` crea un cluster di prova locale (vedi [VM sperimentali](/it/docs/experimental-vms)).

## Ispezionare e modificare un cluster

```bash
rdc cluster status                          # all clusters
rdc cluster status prod                     # one cluster's configuration
rdc cluster scale prod --pool workers --count 5 # add or remove machines
rdc cluster join <machine> --cluster prod   # adopt an existing machine as an agent node
rdc cluster evict <machine>                 # drain and remove a node
rdc cluster destroy prod                    # tear down members and remove from the config
```

Un pool `k8s-agent` si scala sul posto. Far crescere un pool in questo modo per ora funziona solo con `--provider kvm`. Presso un provider cloud, crea prima la macchina e aggiungila con `rdc cluster join`. Per far crescere un pool `ceph` si usa direttamente cephadm.

## Ottenere un kubeconfig

```bash
rdc cluster kubeconfig prod
```

Il kubeconfig viene recuperato via SSH su richiesta e conservato in cache in locale con permessi riservati al proprietario. Non viene mai memorizzato nel file di configurazione.

## Creare lo snapshot di un cluster

```bash
rdc cluster snapshot create prod --snapshot before-upgrade
rdc cluster snapshot list prod
```

Lo snapshot copre ogni datastore basato su Ceph in un unico istante e non ferma nulla. È coerente in caso di crash: sincronizza prima una scrittura specifica se deve essere inclusa. Un datastore sul backend locale è elencato come esterno allo snapshot.

## Correlati

- [Kubernetes](/it/docs/kubernetes)
- [Piattaforma Kubernetes](/it/docs/kubernetes-platform)
- [Configurazione della macchina](/it/docs/setup)
