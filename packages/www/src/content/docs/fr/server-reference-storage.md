---
title: "Référence du serveur : stockage"
description: "Backends de datastore sur un serveur : BTRFS local ou Ceph RBD, fonctionnement des forks sur chacun, et renet kube pour les nœuds de cluster."
category: "Concepts"
tags:
  - operations
  - storage
subcategory: architecture
order: 3.2
language: fr
sourceHash: "ea0b21e091249d17"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Référence du serveur : stockage

Un datastore contient les dépôts d'une machine. Il est soit local, un système de fichiers BTRFS sur le disque de la machine, ce qui est la valeur par défaut, soit adossé à un cluster Ceph externe par une image RBD. Le backend est choisi à l'initialisation du datastore. Les commandes de dépôt se comportent de la même façon sur les deux. Pour un aperçu des commandes, voir [Référence du serveur : commandes](/fr/docs/server-reference-commands).

## Initialiser un datastore

```bash
# Local backend (default)
renet datastore init --size 50G

# Ceph backend: BTRFS on an RBD image from an external Ceph cluster
renet datastore init --backend ceph --pool rbd --image {name} --cluster ceph
```

## En quoi les forks diffèrent

- **Local :** un fork est un reflink BTRFS de l'image du dépôt.
- **Ceph :** un fork est un instantané RBD, protégé et cloné. Créez-en un au niveau du datastore avec `renet datastore fork --parent {image} --tag {tag}`.

Les deux sont en copie sur écriture et en temps constant quelle que soit la taille des données. Voir [Architecture](/fr/docs/architecture) pour le modèle.

Sur le backend Ceph, il n'y a pas de couche de chiffrement par image : la mémoire des nœuds suit donc le réglage des daemons Ceph. Un second client peut mapper la même image en lecture seule avec une surcouche locale en copie sur écriture, ce qui convient à une montée en charge en lecture majoritaire.

## Paquets Ceph sur openSUSE Leap

Sur openSUSE Leap 16.0, `renet ceph install` installe une version figée de `ceph-common` et `cephadm` depuis le dépôt OBS en amont. OBS ne garde que sa dernière version : la version figée disparaît donc quand OBS reconstruit. Pour installer depuis une copie, placez une URL sur la première ligne de `/etc/rediacc/ceph-zypper-mirror` :

```bash
echo 'https://mirror.example.com/ceph-squid/16.0/' | sudo tee /etc/rediacc/ceph-zypper-mirror
```

Le miroir doit servir le dépôt OBS sans modification, car les contrôles de signature restent actifs. Un dépôt re-signé est refusé. La variable d'environnement `REDIACC_CEPH_ZYPPER_MIRROR` remplace le fichier, et une valeur invalide est ignorée avec une ligne de journal.

## Nœuds de cluster

Sur un nœud de cluster, `renet kube` est le pendant de `renet compose`. Il définit `KUBECONFIG` et applique des manifestes ou des charts Helm depuis le `up()` d'un Rediaccfile :

```bash
sudo renet kube apply -f manifests/      # apply into the repository's namespace
sudo renet kube -- get pods              # kubectl in the pinned namespace
```

Le workflow utilisateur est décrit dans [Kubernetes](/fr/docs/kubernetes), piloté par `rdc cluster` et les commandes de dépôt.

## Voir aussi

- [Référence du serveur](/fr/docs/server-reference)
- [Plateforme Kubernetes](/fr/docs/kubernetes-platform)
- [Configuration d'une machine](/fr/docs/setup)
