---
title: "Kubernetes"
description: "Exécutez Kubernetes avec le même modèle de dépôt que Docker : un dépôt est un espace de noms, et un cluster en marche peut être forké ou déplacé avec ses données."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 6
language: fr
sourceHash: "93422edf05f86ba9"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Kubernetes

Les clusters Kubernetes suivent le même modèle que les dépôts Docker. Un cluster est un ensemble nommé de machines, un dépôt est un espace de noms à l'intérieur, et les forks copient les données instantanément. Un cluster en marche, données comprises, peut être forké ou déplacé vers une autre machine du même stockage Ceph avec une courte bascule. Les charges de travail redémarrent sur la destination : c'est donc une bascule mesurée, pas un arrêt nul. Le déplacement vers un cluster sur un autre stockage Ceph est expérimental : la commande le prend en charge, mais il n'a pas été éprouvé de bout en bout.

Le cluster exécute [k3s](https://k3s.io/), installé et géré par Rediacc.

## Concepts

| Concept | Dépôt Docker | Dépôt Kubernetes |
|---|---|---|
| Environnement d'exécution | Daemon Docker isolé | Espace de noms dans un cluster |
| Variable d'environnement | `DOCKER_HOST` | `KUBECONFIG` |
| Déployé par | `renet compose` dans le Rediaccfile | Les fichiers de `manifests/`, appliqués par `rdc repo up` |
| Fork | Copie du dépôt | Copie de l'espace de noms et de ses volumes |
| Copie d'un ensemble | Sans objet | `rdc cluster fork`, `rdc cluster migrate` |

Les nœuds du cluster sont enregistrés comme des machines ordinaires nommées `<cluster>-<pool>-<n>`. Les commandes d'état et de terminal fonctionnent sur eux sans changement. Les sauvegardes vers un stockage ne couvrent que les dépôts Docker : les dépôts d'un cluster ne sont pas inclus.

## Créer un dépôt dans un cluster

L'emplacement d'un dépôt détermine son environnement d'exécution. Il n'y a pas d'option de type.

```bash
rdc repo create orders -m server-1 --size 10G     # Docker repository on a machine
rdc repo create orders --datastore prod --size 10G  # Kubernetes repository: namespace "orders" in cluster "prod"
```

La plupart des commandes de dépôt acceptent un dépôt Kubernetes et résolvent elles-mêmes son emplacement : `fork`, `push`, `pull`, `up`, `down`, `resize`, `sync` et les autres. Pour utiliser `kubectl` directement :

```bash
rdc cluster kubeconfig prod    # fetches and caches the kubeconfig, prints the KUBECONFIG export
```

## Déployer sur un cluster

`rdc repo up` applique chaque fichier du dossier `manifests/` du dépôt à son espace de noms, puis exécute `up()` du Rediaccfile. Les sous-dossiers ne sont pas lus. Le Rediaccfile n'a besoin d'aucune commande pour les manifestes :

```bash
up() { :; }
down() { :; }
```

`KUBECONFIG` est défini dans les deux fonctions, mais pas `DOCKER_HOST`. Un Rediaccfile qui contient `renet compose` est refusé sur un cluster : un même Rediaccfile ne peut donc pas servir à la fois une machine et un cluster. Rediacc ne convertit pas un fichier compose en manifestes.

## Forker un dépôt

```bash
rdc repo fork orders --tag joseph
```

Cela crée l'espace de noms `orders-joseph` dans le même cluster, copie chaque volume et déploie les charges de travail. Avec un token Cloudflare, l'URL du fork est active aussitôt sous le certificat générique du parent. Les forks copient toujours les données et prennent quelques secondes, quelle que soit la taille des données. Voir [Réseau](/fr/docs/networking) pour les URL.

## Forker ou déplacer un cluster entier

Les opérations sur un cluster entier agissent sur l'ensemble du lieu avec tous ses dépôts :

```bash
rdc cluster fork prod --to spare --tag staging   # clone onto another cluster's nodes, parent keeps running
rdc cluster migrate prod --to server-2           # stop, attach the volumes on server-2, start again
rdc cluster rehearse prod --on spare             # fork, bring up, check health, discard
```

La copie est cohérente après plantage, comme après un cycle d'alimentation. Par défaut, un fork de cluster garde les écritures dans une surcouche temporaire (`--writes local`). Passez `--writes ceph` pour un clone durable. La destination d'un fork doit être un autre cluster, car deux clusters ne peuvent pas partager un même hôte.

## Voir aussi

- [Clusters Kubernetes](/fr/docs/kubernetes-clusters) : déclarer, provisionner, redimensionner et capturer
- [Plateforme Kubernetes](/fr/docs/kubernetes-platform) : stockage, distribution, registre et URL
- [Réseau](/fr/docs/networking)
- [Architecture](/fr/docs/architecture)
