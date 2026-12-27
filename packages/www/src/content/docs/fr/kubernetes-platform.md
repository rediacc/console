---
title: "Plateforme Kubernetes"
description: "Stockage, distributions prises en charge, registre d'images, URL des services et logiciels tiers fournis avec les clusters Rediacc."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 6.5
language: fr
sourceHash: "32691f792ec7f091"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Plateforme Kubernetes

Cette page décrit ce qu'un cluster Rediacc fournit sous les charges de travail : le stockage, la distribution Kubernetes, les récupérations d'images et les URL des services. Pour les commandes, voir [Kubernetes](/fr/docs/kubernetes) et [Clusters Kubernetes](/fr/docs/kubernetes-clusters).

## Stockage

Les volumes persistants de chaque dépôt se forkent indépendamment de ceux des autres, et un fork partage les données inchangées avec sa source : il est donc prêt en quelques secondes. Deux backends existent :

- **Ceph.** Les volumes sont des images de blocs Ceph. Rediacc provisionne le pool Ceph en dehors de Kubernetes, et chaque cluster et chaque fork obtient son propre espace de noms pour l'isolation. Ceph adosse aussi les dépôts Docker simples.
- **Local.** Sans Ceph, chaque volume vit dans le datastore de la machine.

Voir [Référence du serveur](/fr/docs/server-reference-storage) pour les commandes de datastore.

## Distribution

| Distribution | État |
|---|---|
| k3s | Par défaut, intégrée et installée par Rediacc. Son Traefik et son répartiteur de charge fournis sont désactivés au profit du proxy Rediacc. |
| Externe | Apportez un kubeconfig. Les contrôles de santé et l'accès au kubeconfig fonctionnent, et les commandes de cycle de vie indiquent qu'elles ne s'appliquent pas. |

Le fork et la migration d'un cluster refusent de s'exécuter sur une distribution qui ne peut pas embarquer son état, avec une erreur claire.

## Registre d'images

Un cache de passage facultatif sur les nœuds de contrôle évite les limites de débit en amont et les récupérations refusées. Il met en cache docker.io, ghcr.io et quay.io. Un miroir pair à pair permet aux nœuds de partager les images déjà récupérées, activé avec `rdc cluster create --embedded-registry`. Le registre n'est qu'un cache, et les forks et les déplacements emportent les images que le cluster détient déjà.

## URL des services

Les URL des dépôts Kubernetes placent l'espace de noms dans l'étiquette la plus à gauche et le cluster dans la deuxième :

```
{service}--{repo}.{cluster}.{machine}.{base}          repository
{service}--{repo}-{tag}.{cluster}.{machine}.{base}    fork
```

Avec un token Cloudflare, un seul certificat générique et un seul enregistrement DNS couvrent le cluster. Les espaces de noms et les forks héritent du certificat générique et de l'enregistrement DNS du parent : les URL des forks sont donc actives aussitôt. Sans token, chaque adresse obtient [son propre certificat](/fr/docs/networking-tls). Le routeur découvre les services annotés avec des valeurs `rediacc.*`, l'équivalent Kubernetes des labels Docker. Voir [Réseau](/fr/docs/networking).

## Logiciels tiers

Rediacc livre plusieurs binaires tiers, dont k3s. Affichez leurs versions, leurs licences et leurs URL de sources :

```bash
rdc legal credits
rdc legal credits --licenses    # full license texts
```

## Voir aussi

- [Kubernetes](/fr/docs/kubernetes)
- [Clusters Kubernetes](/fr/docs/kubernetes-clusters)
- [Architecture](/fr/docs/architecture)
