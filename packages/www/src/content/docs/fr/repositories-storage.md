---
title: "Stockage et dimensionnement d'un dépôt"
description: "Redimensionnez un dépôt, rendez l'espace libéré au pool avec trim, et laissez la machine agrandir et nettoyer les dépôts automatiquement."
category: "Guides"
tags:
  - repositories
  - storage
subcategory: workloads
order: 4.1
language: fr
sourceHash: "b29fc2faf638eb21"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Stockage et dimensionnement d'un dépôt

La taille d'un dépôt est un maximum, pas une allocation : le dépôt n'utilise de l'espace du datastore que pour les données réellement écrites. Trois outils la gèrent : le redimensionnement pour le maximum, trim pour rendre les blocs libérés au pool, et une politique de taille qui fait les deux automatiquement.

## Redimensionner

```bash
rdc repo expand my-app --size 5G    # online, grow-only, zero downtime
rdc repo resize my-app --size 20G   # offline, grow or shrink
```

`repo expand` fonctionne pendant que le dépôt est monté et ne peut pas réduire. `repo resize` exige que le dépôt soit d'abord démonté (`rdc repo down my-app --unmount`).

## Récupérer de l'espace avec trim

Supprimer des fichiers à l'intérieur d'un dépôt ne libère de l'espace que pour ce dépôt. `repo trim` rend ces blocs au pool partagé du datastore, en ligne et sans interruption.

```bash
rdc repo trim -m server-1                  # every mounted repository plus the datastore
rdc repo trim my-app                       # one repository
rdc repo trim -m server-1 --report-only    # show reclaimable space, trim nothing
rdc repo trim -m server-1 --docker         # also clear stopped containers, dangling images and build cache
```

- Un dépôt sous sauvegarde active est sauté et signalé, car la sauvegarde référence encore ses blocs.
- Un second trim juste après le premier signale 0 octet. C'est normal.
- `--docker` ne supprime jamais les images étiquetées. `--docker-volumes` supprime aussi les volumes inutilisés, ce qui détruit des données, et n'est disponible que depuis la CLI. `--docker` s'exécute même pendant une sauvegarde.

Pour un nettoyage plus poussé du stockage Docker d'un dépôt, utilisez `rdc repo prune` (une exécution à blanc tant que `--apply` n'est pas passé).

## Politique de taille automatique

Une politique active la croissance automatique en ligne et les trims planifiés. La machine applique les politiques toutes les quelques minutes.

```bash
rdc repo policy set -m server-1 --auto-trim true                       # machine-wide default
rdc repo policy set my-app --auto-grow true --max-quota 50G            # per repository
rdc repo policy get my-app                                             # stored and effective policy
```

| Option | Signification | Par défaut |
|---|---|---|
| `--auto-grow` | Agrandir en ligne lorsque le système de fichiers franchit le seuil | désactivé |
| `--max-quota` | Plafond de la croissance automatique. Obligatoire avec `--auto-grow` : le définir vaut consentement au surdimensionnement du pool | aucun |
| `--grow-threshold` | Pourcentage d'utilisation du système de fichiers qui déclenche une croissance | 85 |
| `--grow-step` | Croissance par étape : absolue (`10G`) ou en pourcentage (`20%`) | 20% |
| `--grow-when-free-bytes` | Agrandir aussi lorsque l'espace libre tombe sous cette taille | désactivé |
| `--auto-trim` | Exécuter des trims planifiés | désactivé |
| `--trim-interval` | Nombre minimal d'heures entre deux trims | 24 |

Garde-fous :

- La croissance automatique refuse lorsque l'espace libre du pool est sous une réserve.
- La croissance automatique attend entre deux croissances du même dépôt et ne dépasse jamais `--max-quota`.
- Rien ne se réduit automatiquement. Réduire le maximum reste un `repo resize` manuel, avec le dépôt démonté.
- Un réglage par dépôt remplace la valeur par défaut de la machine, et un `policy set` répété ne modifie que les options passées.

La même commande définit les [limites de ressources](/fr/docs/repositories-limits).

## Voir aussi

- [Dépôts](/fr/docs/repositories)
- [Nettoyage](/fr/docs/pruning)
- [Supervision](/fr/docs/monitoring)
