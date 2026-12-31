---
title: "Référence du serveur : stockage"
description: "Backends de datastore sur un serveur : disque local ou Ceph, ce que coûtent les forks sur chacun, et la commande de déploiement pour les nœuds de cluster."
category: "Concepts"
tags:
  - operations
  - storage
subcategory: architecture
order: 3.2
language: fr
sourceHash: "fbbb0debae14fc8c"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Référence du serveur : stockage

Un datastore contient les dépôts d'une machine. Il est soit local, sur le disque propre de la machine, ce qui est la valeur par défaut, soit adossé à un cluster Ceph externe. Le backend est choisi à la création du datastore. Les commandes de dépôt se comportent de la même façon sur les deux. Pour un aperçu des commandes, voir [Référence du serveur : commandes](/fr/docs/server-reference-commands).

## Initialiser un datastore

```bash
# Local backend (default)
rdc datastore create ds-server-1 -m server-1 --size 50G

# Ceph backend: the datastore lives on an image in an external Ceph cluster
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image {name} --size 50G
```

Les options et les commandes de déplacement et de retrait sont décrites dans [Configuration d'une machine : datastore](/fr/docs/setup-datastore).

## En quoi les forks diffèrent

- **Local :** chaque dépôt se forke seul avec `rdc repo fork`.
- **Ceph :** les dépôts se forkent de la même façon, et un datastore entier peut aussi être forké d'un coup avec `rdc datastore fork {datastore} --tag {tag}`.

Sur les deux, un fork partage les données inchangées avec sa source : il est donc prêt en quelques secondes quelle que soit la taille et n'occupe de disque supplémentaire qu'au fil de ses modifications. Voir [Architecture](/fr/docs/architecture) pour le modèle.

Sur les deux backends, chaque dépôt est chiffré avec sa propre clé. Le volume Ceph sous-jacent n'est pas chiffré une seconde fois. Sur le backend Ceph, la mémoire des nœuds suit le réglage du cluster Ceph lui-même. Une seconde machine peut attacher le même datastore en lecture seule, ce qui convient à une montée en charge en lecture majoritaire.

## Paquets Ceph sur openSUSE Leap

Sur openSUSE Leap 16.0, Rediacc installe une version figée de `ceph-common` et `cephadm` depuis le dépôt OBS en amont. OBS ne garde que sa dernière version : la version figée disparaît donc quand OBS reconstruit. Pour installer depuis une copie, placez une URL sur la première ligne de `/etc/rediacc/ceph-zypper-mirror` :

```bash
echo 'https://mirror.example.com/ceph-squid/16.0/' | sudo tee /etc/rediacc/ceph-zypper-mirror
```

Le miroir doit servir le dépôt OBS sans modification, car les contrôles de signature restent actifs. Un dépôt re-signé est refusé. La variable d'environnement `REDIACC_CEPH_ZYPPER_MIRROR` remplace le fichier, et une valeur invalide est ignorée avec une ligne de journal.

## Nœuds de cluster

Il n'y a rien à taper sur un nœud de cluster. `rdc repo up` applique les fichiers du dossier `manifests/` du dépôt à son espace de noms. Pour utiliser `kubectl`, exécutez-le sur le poste de travail avec le kubeconfig du cluster :

```bash
rdc cluster kubeconfig prod          # prints an export line for KUBECONFIG; run that line
kubectl get pods --namespace orders    # the namespace has the name of the repository
```

Le workflow utilisateur est décrit dans [Kubernetes](/fr/docs/kubernetes), piloté par `rdc cluster` et les commandes de dépôt.

## Voir aussi

- [Référence du serveur](/fr/docs/server-reference)
- [Plateforme Kubernetes](/fr/docs/kubernetes-platform)
- [Configuration d'une machine](/fr/docs/setup)
