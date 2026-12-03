---
title: Stockage et chiffrement
description: "Comment les dépôts sont chiffrés avec LUKS, les deux backends de datastore et les dépôts Kubernetes"
category: Concepts
tags:
  - repositories
  - storage
subcategory: architecture
order: 0.1
language: fr
sourceHash: "ba59d5b5e6625120"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# Stockage et chiffrement

Les dépôts sont des images disque chiffrées avec LUKS, conservées dans un datastore propre à chaque machine. Cette page couvre le modèle de chiffrement, les deux backends de datastore et les dépôts Kubernetes. Pour la conception d'ensemble, voir [Architecture](/fr/docs/architecture).

## Chiffrement LUKS

Les dépôts sont stockés dans le datastore du serveur (par défaut `/mnt/rediacc`). Chaque dépôt :

1. A une phrase secrète de chiffrement générée aléatoirement, appelée l'identifiant.
2. Est un seul fichier image, `{datastore}/repos/{guid}.img`.
3. Est ouvert avec `cryptsetup` lorsqu'on y accède.

L'identifiant est stocké dans la configuration de la CLI et **jamais** sur le serveur : sans lui, les données ne peuvent pas être lues. Lorsque le démarrage automatique est activé, un fichier de clé secondaire reste sur le serveur afin que le dépôt soit monté au démarrage.

## Backends de stockage

Le backend est choisi une seule fois, lors de `datastore init`.

| Backend | Où vivent les octets | Comment fonctionne un fork |
|---|---|---|
| **Local** (par défaut) | Un système de fichiers BTRFS sur périphérique loop, sur le disque de la machine, avec des images LUKS à l'intérieur | Un seul `cp --reflink=always` |
| **Ceph RBD** | Une image RBD d'un cluster Ceph externe avec du BTRFS simple par-dessus | Instantané RBD, protection et clone |

Les deux backends présentent le même modèle de dépôt, de sorte que les commandes `repo`, les sauvegardes et les forks se comportent de la même façon. Avec Ceph, LUKS n'est pas utilisé au niveau du datastore et l'isolation par locataire vient des espaces de noms RADOS. Voir [Configuration d'une machine](/fr/docs/setup) pour initialiser chaque backend et [Référence du serveur](/fr/docs/server-reference) pour les commandes de datastore.

## Dépôts Kubernetes

Une machine peut aussi héberger des **clusters**. Le cluster est le conteneur, et un dépôt Kubernetes est un espace de noms à l'intérieur.

- L'état du cluster de chaque nœud vit dans un fichier image en copie sur écriture, de sorte qu'un cluster se fork et se migre comme un ensemble d'images.
- Un dépôt Kubernetes est l'espace de noms `<repo>` et ses volumes. Les volumes persistants sont des unités distinctes en copie sur écriture, ce qui garde les forks de chaque dépôt indépendants.
- `KUBECONFIG` est injecté comme `DOCKER_HOST` l'est pour les dépôts Docker.

`rdc cluster fork` clone un cluster entier, données comprises, et `rdc cluster migrate` le déplace vers une autre machine ou un autre datacenter avec une courte bascule. Voir [Kubernetes](/fr/docs/kubernetes) pour le modèle, les commandes et les durées de bascule mesurées.

## Voir aussi

- [Architecture](/fr/docs/architecture)
- [Configuration d'une machine](/fr/docs/setup)
- [Kubernetes](/fr/docs/kubernetes)
