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
sourceHash: "30fa7424a082c210"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Kubernetes

Les clusters Kubernetes suivent le même modèle que les dépôts Docker. Un cluster est un ensemble nommé de machines, un dépôt est un espace de noms à l'intérieur, et les forks copient les données instantanément. Un cluster en marche, données comprises, peut être forké ou déplacé vers une autre machine du même stockage Ceph avec une courte bascule. Les charges de travail redémarrent sur la destination : c'est donc une bascule mesurée, pas un arrêt nul. Le déplacement vers un cluster sur un autre stockage Ceph est expérimental : la commande le prend en charge, mais il n'a pas été éprouvé de bout en bout.

Le cluster exécute [k3s](https://k3s.io/), installé et géré par Rediacc.

## Concepts

| Concept | Dépôt Docker | Dépôt Kubernetes |
|---|---|---|
| Environnement d'exécution | Daemon Docker isolé | Espace de noms dans un cluster |
| Variable d'environnement | `DOCKER_HOST` | `KUBECONFIG` |
| Enveloppe de déploiement | `renet compose` | `renet kube` |
| Fork | Copie du dépôt | Copie de l'espace de noms et de ses volumes |
| Copie d'un ensemble | Sans objet | `rdc cluster fork`, `rdc cluster migrate` |

Les nœuds du cluster sont enregistrés comme des machines ordinaires nommées `<cluster>-<pool>-<n>`. Les commandes d'état, de terminal et de sauvegarde fonctionnent sur eux sans changement.

## Créer un dépôt dans un cluster

L'emplacement d'un dépôt détermine son environnement d'exécution. Il n'y a pas d'option de type.

```bash
rdc repo create shop -m server-1 --size 10G     # Docker repository on a machine
rdc repo create shop --datastore prod --size 10G  # Kubernetes repository: namespace "shop" in cluster "prod"
```

La plupart des commandes de dépôt acceptent un dépôt Kubernetes et résolvent elles-mêmes son emplacement : `fork`, `push`, `pull`, `up`, `down`, `resize`, `sync` et les autres. Pour utiliser `kubectl` directement :

```bash
rdc cluster kubeconfig prod    # fetches and caches the kubeconfig, prints the KUBECONFIG export
```

## Prendre en charge les deux environnements dans un Rediaccfile

Déplacer un dépôt entre Docker et Kubernetes repose sur une convention, pas sur une conversion de manifestes. Un dépôt qui fournit les deux chemins dans `up()` et `down()` se déplace librement dans les deux sens. `KUBECONFIG` est défini sur une cible cluster et `DOCKER_HOST` sur une cible machine.

```bash
up() {
  if [ -n "$KUBECONFIG" ]; then
    renet kube apply -f manifests/
  else
    renet compose -- up -d
  fi
}
```

Un dépôt sans l'environnement d'exécution de la destination est refusé après le transfert des données, avec un message qui nomme le chemin manquant. Rien n'est corrompu.

## Forker un dépôt

```bash
rdc repo fork shop --tag joseph
```

Cela crée l'espace de noms `shop-joseph` dans le même cluster, copie chaque volume et déploie les charges de travail. L'URL du fork est active aussitôt sous le certificat générique du parent. Les forks copient toujours les données et prennent quelques secondes, quelle que soit la taille des données. Voir [Réseau](/fr/docs/networking) pour les URL.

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
