---
title: "Dépôts"
description: "Créez, montez, listez, forkez et supprimez des dépôts chiffrés sur des machines distantes."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4
language: fr
sourceHash: "94cbfa44c159155a"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Dépôts

Un dépôt est une unité chiffrée et isolée sur une machine distante, avec sa propre clé qui est conservée dans la configuration du client. Une fois monté, il fournit un système de fichiers isolé pour les données d'application, un daemon Docker dédié distinct de celui de l'hôte, et une plage réseau privée avec une adresse propre pour chaque service.

## Créer un dépôt

```bash
rdc repo create my-app -m server-1 --size 10G
```

`-m, --machine` et `--size` (par exemple `5G` ou `50G`) sont obligatoires. La commande génère les valeurs du dépôt, dont :

- **GUID du dépôt** : identifie le dépôt sur la machine.
- **Clé de disque** : la phrase secrète qui ouvre le disque du dépôt et ses sauvegardes. Elle est conservée dans la configuration du client, dans le champ `credential`, et n'est pas stockée sur la machine.

> **Conservez la clé de disque en lieu sûr.** Une clé de disque perdue signifie que les données ne peuvent pas être récupérées.

## Monter et démonter

Le montage fait partie du déploiement : `rdc repo up` déchiffre et monte le dépôt, puis exécute son Rediaccfile. Il n'existe pas de commande de montage distincte.

```bash
rdc repo up my-app --no-start     # mount only, run no up() steps
rdc repo down my-app --unmount    # stop services, unmount, re-encrypt
```

`--checkpoint` n'est pas accepté dans cette version. L'application démarre à partir de son disque. Voir [Services](/fr/docs/services) pour le démarrage et l'arrêt.

## Vérifier l'état et lister

```bash
rdc repo status my-app
rdc repo list -m server-1
```

La liste affiche une colonne `Type` :

| Type | Signification |
|---|---|
| `grand` | Un dépôt de premier niveau |
| `fork` | Un fork d'un autre dépôt |
| `unknown` | La CLI ne peut pas classer le dépôt, généralement un reste d'une opération interrompue |

Nettoyez les entrées inconnues avec [`rdc machine prune --prune-unknown`](/fr/docs/pruning#delete-unknown-images-with---prune-unknown).

## Fork

Un fork est un nouveau dépôt indépendant avec son propre GUID et sa propre plage réseau. Il partage les données inchangées avec son parent : il est donc prêt en quelques secondes quelle que soit la taille et n'occupe de disque supplémentaire qu'au fil de ses modifications.

```bash
rdc repo fork my-app --tag staging         # creates my-app:staging
rdc repo fork my-app --tag staging --up    # fork, mount and start in one step
rdc repo fork my-app --tag staging --to server-1 --up    # the same on another machine
rdc repo fork my-app --tag scratch --up --no-wait
```

- Un fork démarre avec la clé de disque et les données du parent, y compris les identifiants stockés dans des fichiers. Voir [Ce que Rediacc n'isole pas](/fr/docs/ai-agents-safety#what-rediacc-does-not-isolate).
- Les secrets, les autorisations de GPU et les autorisations de privilèges ne sont pas copiés. Un fork démarre sans eux. Voir [Secrets](/fr/docs/repositories-secrets).
- `--no-wait` rend la main une fois les conteneurs démarrés. Suivez la progression avec `rdc machine status <machine> --containers`.

Pour figer, nommer et fusionner des forks comme des commits git, voir [Branches à la manière de Git](/fr/docs/repo-branching).

## Corriger la propriété

Les fichiers envoyés depuis un poste de travail conservent la propriété de l'utilisateur local. Attribuez-les à l'utilisateur universel `rediacc` :

```bash
rdc repo admin ownership my-app
```

`--uid <uid>` définit un autre propriétaire. `--root-owned` remet à ce propriétaire les fichiers appartenant à root, avec `--dry-run` pour prévisualiser et `--undo` pour annuler. Le [Guide de migration](/fr/docs/migration) indique quand l'utiliser.

## Valider et appliquer un modèle

```bash
rdc repo admin validate my-app
rdc repo admin template apply my-app --template my-template --file ./my-template.json
```

`validate` vérifie l'intégrité du système de fichiers. `template list` affiche les modèles disponibles.

## Supprimer

```bash
rdc repo delete my-app
```

Une application est arrêtée, et sa machine conserve le disque au moins 7 jours. Jusque-là, elle peut être rétablie avec ses données, ses secrets et ses sauvegardes cloud :

```bash
rdc repo deleted list
rdc repo undelete my-app
```

Un fork est supprimé immédiatement, et ses données ne peuvent pas être rétablies. Une personne peut aussi supprimer une application immédiatement, avec `--now` dans un terminal. Un agent IA ne le peut pas.

Ajoutez `--dry-run` pour prévisualiser. Avec `--now`, ajoutez `--purge-backups` pour que ses sauvegardes cloud soient supprimées après le délai de [destruction différée](/fr/docs/backup-restore-retention#delayed-destruction), 7 jours par défaut, au lieu de les laisser expirer.

## Voir aussi

- [Stockage et dimensionnement](/fr/docs/repositories-storage) : redimensionnement, trim et croissance automatique
- [Limites de ressources](/fr/docs/repositories-limits) : mémoire, CPU, E/S et volume en RAM
- [Secrets](/fr/docs/repositories-secrets) : identifiants de déploiement
- [Déplacer un dépôt](/fr/docs/repositories-migrate) : déroulement d'un déplacement et nettoyage
- [Services](/fr/docs/services)
