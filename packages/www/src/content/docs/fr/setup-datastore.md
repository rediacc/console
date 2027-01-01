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
sourceHash: "b56c2d2afe204f83"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
---

# Datastores

Un datastore est le pool de stockage d'une machine qui contient ses dépôts chiffrés. `rdc machine setup` crée par défaut un datastore local, sur le disque propre du serveur. Ce backend convient à presque tous les déploiements sur une seule machine et n'exige rien de plus que le serveur.

## Dimensionner le datastore

`--datastore-size` sur `rdc machine setup` accepte un pourcentage du disque disponible (`95%`, la valeur par défaut) ou une taille absolue comme `50G` ou `1T`. Les dépôts sont dimensionnés séparément à `repo create` et peuvent grandir en marche : le surdimensionnement est donc inutile.

Vérifiez l'espace libre d'une machine :

```bash
rdc machine status server-1 --system
```

## Agrandir un datastore

Un datastore local supplémentaire, c'est-à-dire un de ceux qu'affiche `rdc datastore list`, se redimensionne hors ligne. Arrêtez ses dépôts, détachez-le, redimensionnez-le puis rattachez-le :

```bash
rdc datastore detach ds-server-1
rdc datastore resize ds-server-1 --size 200G
rdc datastore attach ds-server-1 --to server-1
```

Si un redimensionnement est interrompu, relancez la même commande. Elle termine ce qui restait à faire.

Un datastore sur Ceph ne peut que grandir, et il grandit pendant qu'il est rattaché. Exécutez ceci sur la machine qui le détient :

```bash
sudo renet datastore expand --name ds-server-1 --size 200G
```

Le datastore que crée `rdc machine setup` ne figure pas dans cette liste. Agrandissez-le pendant qu'il est utilisé, sur la machine elle-même :

```bash
sudo renet datastore expand --path /mnt/rediacc --size 200G
```

Les volumes des dépôts à l'intérieur du datastore sont agrandis séparément avec `rdc repo expand` (en marche) ou `rdc repo resize` (arrêté).

## Utiliser Ceph pour un stockage partagé

Pour un stockage partagé ou à montée en charge horizontale, créez plutôt le datastore sur un cluster Ceph externe. Le datastore vit sur une image de blocs Ceph (RBD), peut se déplacer entre machines, et les forks y sont tout aussi rapides que sur un datastore local.

```bash
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image datastore-server1 --size 100G
```

| Option | Description |
|--------|-------------|
| `--backend <type>` | `local` (sur le disque propre de la machine, reste sur la machine) ou `rbd` (Ceph, déplaçable entre machines) |
| `--pool <name>` | Pool Ceph, `rbd` par défaut |
| `--image <name>` | Nom de l'image RBD, le nom du datastore par défaut |
| `--cluster <name>` | Lier le datastore à un cluster Kubernetes ; il ne contient alors que des dépôts Kubernetes |

La configuration ne stocke que les noms du pool et de l'image. Les trousseaux Ceph restent sur les machines.

## Créer un dépôt sur un datastore nommé

```bash
rdc repo create my-app --datastore ds-server-1 --size 10G
```

## Déplacer ou retirer un datastore

| Tâche | Commande |
|------|---------|
| Afficher l'état | `rdc datastore status <datastore>` |
| Rattacher à une autre machine | `rdc datastore attach <datastore> --to <machine>` |
| Le reprendre à une machine disparue | `rdc datastore attach <datastore> --to <machine> --force` |
| Détacher de sa machine | `rdc datastore detach <datastore>` |
| Forker un datastore | `rdc datastore fork <datastore> --tag <tag>` |
| Supprimer | `rdc datastore delete <datastore>` |

Un datastore sur Ceph appartient à une seule machine à la fois. `--force` exclut l'ancienne machine et, à son retour, elle ne touche plus au datastore. Il faut pour cela une version actuelle sur chaque machine qui utilise le datastore : mettez chacune à jour avec `rdc machine setup <machine>` et redémarrez-la une fois. Une version plus ancienne ne sait pas à qui est le datastore et peut le monter une seconde fois, ce qui détruit les données. Elle utilise aussi une seule connexion Ceph pour tous ses datastores : l'exclure de l'un arrête donc aussi les autres.

Quand aucune machine n'est inscrite comme propriétaire, il se peut qu'une version plus ancienne ait utilisé le datastore en dernier, et `--force` seul est refusé. N'ajoutez `--old-machine-is-gone` que si cette machine reste éteinte ou ne redémarre jamais son ancienne version. Un fork ne peut pas être repris à une machine disparue : créez un nouveau fork de son parent.

La clé Ceph de chaque machine a besoin des droits `mon 'profile rbd'` et `osd 'profile rbd pool=<pool>'`. Avec une clé plus restreinte, un datastore reste détaché après un redémarrage, et `--force` est refusé.

## Voir aussi

- [Configuration d'une machine](/fr/docs/setup) pour le démarrage en trois commandes
- [Architecture](/fr/docs/architecture) pour la comparaison des deux backends
- [Kubernetes](/fr/docs/kubernetes) pour les clusters et les volumes persistants
- [Dépôts](/fr/docs/repositories) pour la création et le redimensionnement des dépôts
