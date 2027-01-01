---
title: Stockage et chiffrement
description: "Comment les dépôts sont chiffrés au repos avec une clé conservée dans la configuration du client, les deux backends de datastore et les dépôts Kubernetes"
category: Concepts
tags:
  - repositories
  - storage
subcategory: architecture
order: 0.1
language: fr
sourceHash: "f5d9b49f65289ae0"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

# Stockage et chiffrement

Sur les deux backends de stockage, chaque dépôt est chiffré au repos avec sa propre clé, et cette clé est conservée dans la configuration du client. Les dépôts sont conservés dans un datastore propre à chaque machine. Cette page couvre ce que le chiffrement protège, les deux backends de datastore et les dépôts Kubernetes. Pour la conception d'ensemble, voir [Architecture](/fr/docs/architecture).

Les dépôts sont stockés dans le datastore du serveur (par défaut `/mnt/rediacc`). Chaque dépôt :

1. A une phrase secrète générée aléatoirement, appelée la clé de disque.
2. Est chiffré dans son intégralité : données applicatives, images Docker et volumes compris.
3. N'est déverrouillé que lorsqu'il est monté, et uniquement avec sa clé de disque.

La clé de disque est stockée dans la configuration de la CLI et **jamais** sur le serveur : tant que l'application est arrêtée et verrouillée, personne ne peut lire les données sans elle, pas même avec l'accès root au serveur ou une copie de ses disques. Pendant que l'application s'exécute, une personne disposant de l'accès root au serveur le peut. Lorsque le démarrage automatique est activé, une clé secondaire reste sur le serveur afin que le dépôt soit monté au démarrage. Voir [Démarrage automatique](/fr/docs/services-autostart).

## Backends de stockage

Le backend est choisi une seule fois, à la création du datastore.

| Backend | Où vivent les données | Forks |
|---|---|---|
| **Local** (par défaut) | Un datastore sur le disque de la machine elle-même | Prêts en quelques secondes quelle que soit la taille, de l'espace disque supplémentaire seulement au fil des modifications du fork |
| **Ceph RBD** | Une image sur un cluster Ceph externe | Idem, et un datastore entier peut être forké d'un coup avec `rdc datastore fork` |

Les deux backends présentent le même modèle de dépôt, de sorte que les commandes `repo`, les sauvegardes et les forks se comportent de la même façon. Avec Ceph, les locataires sont isolés les uns des autres à l'intérieur du cluster Ceph. Chaque dépôt est chiffré avec sa propre clé sur les deux backends. Le volume Ceph sous-jacent n'est pas chiffré une seconde fois. Voir [Configuration d'une machine](/fr/docs/setup) pour initialiser chaque backend et [Référence du serveur](/fr/docs/server-reference) pour les commandes de datastore.

## Dépôts Kubernetes

Une machine peut aussi héberger des **clusters**. Le cluster est le conteneur, et un dépôt Kubernetes est un espace de noms à l'intérieur.

- Un cluster, état et données compris, se forke et se migre comme une seule unité.
- Un dépôt Kubernetes est l'espace de noms `<repo>` et ses volumes. Les volumes persistants de chaque dépôt se forkent indépendamment de ceux des autres.
- `KUBECONFIG` est injecté comme `DOCKER_HOST` l'est pour les dépôts Docker.

`rdc cluster fork` clone un cluster entier, données comprises, et `rdc cluster migrate` le déplace vers une autre machine du même stockage Ceph avec une courte bascule. Voir [Kubernetes](/fr/docs/kubernetes) pour le modèle, les commandes et les durées de bascule mesurées.

## Voir aussi

- [Architecture](/fr/docs/architecture)
- [Configuration d'une machine](/fr/docs/setup)
- [Kubernetes](/fr/docs/kubernetes)
