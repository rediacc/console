---
title: "Datastores"
description: "Dimensionnez, agrandissez et choisissez un backend pour le pool de stockage qui contient les dépôts chiffrés."
category: "Guides"
tags:
  - getting-started
  - storage
subcategory: setup
order: 3.1
language: fr
sourceHash: "52f6f62f6b96fb4b"
sourceCommit: "ec7f8614b5825d019205c042b202b82f0afe8a79"
---

# Datastores

Un datastore est le pool de stockage d'une machine qui contient les images des dépôts. `rdc machine setup` crée par défaut un datastore local : un système de fichiers BTRFS adossé à un fichier sur le disque propre du serveur. Ce backend convient à presque tous les déploiements sur une seule machine et n'exige rien de plus que le serveur.

## Dimensionner le datastore

`--datastore-size` sur `rdc machine setup` accepte un pourcentage du disque disponible (`95%`, la valeur par défaut) ou une taille absolue comme `50G` ou `1T`. Les dépôts sont dimensionnés séparément à `repo create` et peuvent grandir en marche : le surdimensionnement est donc inutile.

Vérifiez l'espace libre d'une machine :

```bash
rdc machine status server-1 --system
```

## Agrandir un datastore

Redimensionnez en ligne, en nommant le datastore qu'affiche `rdc datastore list` :

```bash
rdc datastore resize ds-server-1 --size 200G
```

Les volumes des dépôts à l'intérieur du datastore sont agrandis séparément avec `rdc repo expand` (en marche) ou `rdc repo resize` (arrêté).

## Utiliser Ceph pour un stockage partagé

Pour un stockage partagé ou à montée en charge horizontale, créez plutôt le datastore sur un cluster Ceph externe. Le datastore vit sur une image RBD avec BTRFS par-dessus, et les forks utilisent des clones RBD en copie sur écriture au lieu de reflinks BTRFS.

```bash
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image datastore-server1 --size 100G
```

| Option | Description |
|--------|-------------|
| `--backend <type>` | `local` (adossé à un fichier, reste sur la machine) ou `rbd` (Ceph, déplaçable entre machines) |
| `--pool <name>` | Pool Ceph, `rbd` par défaut |
| `--image <name>` | Nom de l'image RBD, le nom du datastore par défaut |
| `--cluster <name>` | Lier le datastore à un cluster Kubernetes ; il ne contient alors que des dépôts Kubernetes |

La configuration ne stocke que les noms du pool et de l'image. Les trousseaux Ceph restent sur les machines.

## Créer un dépôt sur un datastore nommé

```bash
rdc repo create my-app -m server-1 --datastore ds-server-1 --size 10G
```

## Déplacer ou retirer un datastore

| Tâche | Commande |
|------|---------|
| Afficher l'état | `rdc datastore status <datastore>` |
| Rattacher à une autre machine | `rdc datastore attach <datastore> --to <machine>` |
| Détacher de sa machine | `rdc datastore detach <datastore>` |
| Forker un datastore | `rdc datastore fork <datastore> --tag <tag>` |
| Supprimer | `rdc datastore delete <datastore>` |

## Voir aussi

- [Configuration d'une machine](/fr/docs/setup) pour le démarrage en trois commandes
- [Architecture](/fr/docs/architecture) pour la comparaison des deux backends
- [Kubernetes](/fr/docs/kubernetes) pour les clusters et les volumes persistants
- [Dépôts](/fr/docs/repositories) pour la création et le redimensionnement des dépôts
