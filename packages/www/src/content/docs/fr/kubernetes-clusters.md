---
title: "Clusters Kubernetes"
description: "Déclarez, provisionnez, redimensionnez, capturez et supprimez des clusters avec rdc cluster."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 6.4
language: fr
sourceHash: "cb5828c9e951fc17"
sourceCommit: "a1bc5dcac4aac75431173faecba0f9c5aa26b299"
---

# Clusters Kubernetes

Un cluster est un ensemble nommé de pools de nœuds sur un réseau privé. Il est d'abord déclaré dans la configuration, puis provisionné. Cette page couvre les commandes du cycle de vie. Pour le modèle et les forks, voir [Kubernetes](/fr/docs/kubernetes).

## Créer un cluster

1. Déclarez le cluster et ses pools. Rien n'est encore provisionné :

   ```bash
   rdc cluster create prod --declare-only \
     --provider my-linode \
     --pool ceph:ceph:3 \
     --pool k8s:k8s-server:1 \
     --pool workers:k8s-agent:2
   ```

   Une spécification de pool est `name:role:count[:size]`. Les rôles sont `ceph`, `k8s-server`, `k8s-agent` et `hyperconverged`. Un cluster a un seul serveur de contrôle : si plusieurs sont déclarés, seul le premier est installé. Les nœuds hyperconvergés exécutent ensemble le stockage et Kubernetes et sont un choix explicite, car les deux se disputent la mémoire.

2. Provisionnez les machines, configurez l'agent Rediacc sur chacune et installez les composants, Ceph en premier :

   ```bash
   rdc cluster create prod
   ```

Les fournisseurs cloud provisionnent via OpenTofu, comme le fait `rdc machine provision`. `--provider kvm` crée un cluster de test local (voir [VM expérimentales](/fr/docs/experimental-vms)).

## Inspecter et modifier un cluster

```bash
rdc cluster status                          # all clusters
rdc cluster status prod                     # one cluster's configuration
rdc cluster scale prod --pool workers --count 5 # add or remove machines
rdc cluster join <machine> --cluster prod   # adopt an existing machine as an agent node
rdc cluster evict <machine>                 # drain and remove a node
rdc cluster destroy prod                    # tear down members and remove from the config
```

Les pools `k8s-agent` se redimensionnent sur place. Agrandir un pool de cette façon ne fonctionne pour l'instant qu'avec `--provider kvm`. Chez un fournisseur cloud, créez d'abord la machine et ajoutez-la avec `rdc cluster join`. Agrandir un pool `ceph` se fait directement avec cephadm.

## Obtenir un kubeconfig

```bash
rdc cluster kubeconfig prod
```

Le kubeconfig est récupéré par SSH à la demande et mis en cache localement avec des permissions réservées au propriétaire. Il n'est jamais stocké dans le fichier de configuration.

## Capturer un instantané d'un cluster

```bash
rdc cluster snapshot create prod --snapshot before-upgrade
rdc cluster snapshot list prod
```

L'instantané couvre chaque datastore adossé à Ceph au même instant et n'arrête rien. Il est cohérent après plantage : synchronisez d'abord une écriture précise si elle doit être incluse. Les datastores du backend local sont indiqués comme hors de l'instantané.

## Voir aussi

- [Kubernetes](/fr/docs/kubernetes)
- [Plateforme Kubernetes](/fr/docs/kubernetes-platform)
- [Configuration d'une machine](/fr/docs/setup)
