---
title: "Dépôts"
description: "Créez, montez, listez, forkez et supprimez des dépôts chiffrés avec LUKS sur des machines distantes."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4
language: fr
sourceHash: "a55e02da7f8ec219"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# Dépôts

Un dépôt est une image disque chiffrée avec LUKS sur une machine distante. Une fois monté, il fournit un système de fichiers isolé pour les données d'application, un daemon Docker dédié distinct de celui de l'hôte, et une plage privée d'IP de loopback pour ses services.

## Créer un dépôt

```bash
rdc repo create my-app -m server-1 --size 10G
```

`-m, --machine` et `--size` (par exemple `5G` ou `50G`) sont obligatoires. La commande affiche trois valeurs générées :

- **GUID du dépôt** : identifie l'image chiffrée sur la machine.
- **Identifiant** : la phrase secrète qui déverrouille l'image. Elle est conservée dans la configuration locale de la CLI et n'est pas stockée sur la machine.
- **ID réseau** : sélectionne le sous-réseau de loopback du dépôt.

> **Conservez l'identifiant en lieu sûr.** Un identifiant perdu signifie que les données ne peuvent pas être récupérées.

## Monter et démonter

Le montage fait partie du déploiement : `rdc repo up` déchiffre et monte le dépôt, puis exécute son Rediaccfile. Il n'existe pas de commande de montage distincte.

```bash
rdc repo up my-app --no-start     # mount only, run no up() steps
rdc repo down my-app --unmount    # stop services, unmount, re-encrypt
```

`rdc repo down --checkpoint` crée un point de contrôle CRIU des conteneurs étiquetés `rediacc.checkpoint=true` avant le démontage. Voir [Services](/fr/docs/services) pour le démarrage et l'arrêt.

## Vérifier l'état et lister

```bash
rdc repo status my-app
rdc repo list -m server-1
```

La liste affiche une colonne `Type` :

| Type | Signification |
|---|---|
| `grand` | Un dépôt de premier niveau |
| `fork` | Un fork en copie sur écriture d'un autre dépôt |
| `unknown` | La CLI ne peut pas classer le dépôt, généralement un reste d'une opération interrompue |

Nettoyez les entrées inconnues avec [`rdc machine prune --prune-unknown`](/fr/docs/pruning#phase-3---prune-unknown-surgical).

## Fork

Un fork est un nouveau dépôt avec son propre GUID et son propre ID réseau qui partage les données du parent par copie sur écriture. Le fork prend à peu près le même temps quelle que soit la taille.

```bash
rdc repo fork my-app --tag staging         # creates my-app:staging
rdc repo fork my-app --tag staging --up    # fork, mount and start in one step
rdc repo fork my-app --tag scratch --up --no-wait
```

- Un fork partage l'identifiant et les données sur disque du parent, y compris les identifiants stockés dans des fichiers. Voir [Ce que Rediacc n'isole pas](/fr/docs/ai-agents-safety#what-rediacc-does-not-isolate).
- Les secrets, les autorisations de GPU et les autorisations de privilèges ne sont pas copiés. Un fork démarre sans eux. Voir [Secrets](/fr/docs/repositories-secrets).
- `--no-wait` rend la main une fois les conteneurs démarrés. Suivez la progression avec `rdc machine status <machine> --containers`.

Pour figer, nommer et fusionner des forks comme des commits git, voir [Branches à la manière de Git](/fr/docs/repo-branching).

## Corriger la propriété

Les fichiers envoyés depuis un poste de travail arrivent avec l'UID local. Attribuez-les à l'utilisateur universel (UID 7111) :

```bash
rdc repo admin ownership my-app
```

`--uid <uid>` définit un autre propriétaire. `--root-owned` remet à ce propriétaire les fichiers appartenant à root, avec `--dry-run` pour prévisualiser et `--undo` pour annuler. Le [Guide de migration](/fr/docs/migration) indique quand l'utiliser.

## Valider et appliquer un modèle

```bash
rdc repo admin validate my-app
rdc repo admin template apply my-app --template my-template --file ./my-template.tar.gz
```

`validate` vérifie l'intégrité du système de fichiers. `template list` affiche les modèles disponibles.

## Supprimer

```bash
rdc repo delete my-app
```

La suppression détruit l'image chiffrée et est irréversible. L'entrée de configuration d'un fork est archivée et peut être restaurée avec `rdc repo admin archive restore`. Pour un dépôt grand, `--archive-config` archive aussi l'entrée. Ajoutez `--dry-run` pour prévisualiser, ou `--purge-backups` pour supprimer ses sauvegardes cloud tout de suite au lieu de les laisser expirer.

## Voir aussi

- [Stockage et dimensionnement](/fr/docs/repositories-storage) : redimensionnement, trim et croissance automatique
- [Limites de ressources](/fr/docs/repositories-limits) : mémoire, CPU, E/S et volume en RAM
- [Secrets](/fr/docs/repositories-secrets) : identifiants de déploiement
- [Déplacer un dépôt](/fr/docs/repositories-migrate) : migration à chaud et nettoyage
- [Services](/fr/docs/services)
