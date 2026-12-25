---
title: "Sauvegarde et restauration"
description: "Capturez des instantanés de dépôts chiffrés dans un stockage de chunks, où seules les cellules modifiées sont envoyées et où chaque instantané se restaure directement, ou conservez une copie sur une autre machine."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7
language: fr
sourceHash: "0d2da61a5cca09fd"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Sauvegarde et restauration

Rediacc sauvegarde les dépôts chiffrés et les restaure sur la même machine ou sur une autre. Ce qui quitte la machine est du texte chiffré, et la clé de disque du dépôt, tirée de la configuration, est nécessaire pour restaurer.

Il existe deux chemins indépendants. Un dépôt sauvegardé d'une façon n'est pas sauvegardé de l'autre.

| Chemin | Commande | Usage |
|------|---------|-----|
| Instantanés vers le stockage de chunks | `rdc backup snapshot` | Un historique dans lequel revenir en arrière. Le chemin principal |
| Une copie sur une autre machine | `rdc repo push`, `rdc repo pull` | L'état courant sur un matériel directement contrôlé. Aucun compte cloud |

## Prendre un instantané

```bash
rdc backup snapshot my-app
rdc backup manifests my-app
rdc backup usage
```

La première exécution envoie chaque cellule écrite. Les suivantes n'envoient que les cellules que le magasin ne détient pas déjà, et chaque instantané se restaure directement, sans chaîne d'incréments. Les instantanés exigent un serveur de compte joignable par la machine et un dépôt sous licence ; sans eux, la commande est refusée, `--dry-run` compris. Voir [Instantanés](/fr/docs/backup-restore-snapshots).

## Restaurer

`rdc backup restore` transforme une sauvegarde en dépôt actif. C'est la même commande pour le stockage de chunks et pour une copie qu'un push a laissée sur une machine.

**La première règle de la récupération :** Ne travaillez jamais sur l'unique copie d'un client. Faites d'abord une copie, et restaurez dans un nouvel emplacement.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-yesterday --at <snapshot-id> --up
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

1. Listez les identifiants d'instantanés complets avec `rdc backup manifests my-app -o json` ; le tableau en montre une forme abrégée. La liste contient aussi les instantanés des forks du dépôt et ceux de machines sur lesquelles il se trouvait auparavant, chacun avec son dépôt et sa machine.
2. Choisissez le point dans le temps avec `--at`, qui accepte un identifiant d'instantané ou une heure RFC 3339. Une heure correspond à l'instantané le plus récent de ce dépôt provenant de cette machine, à cet instant ou avant, et une heure sans instantané antérieur est refusée. Avant de lire quoi que ce soit, la restauration indique de quel dépôt, de quelle machine et de quel moment vient l'instantané. Si l'instantané est celui d'un autre dépôt, un fork par exemple, elle demande d'abord, et sans terminal elle s'arrête.
3. Nommez le résultat avec `--as`. Une restauration sous un nouveau nom n'écrase rien, et un nom déjà existant est refusé.
4. Ajoutez `--up` pour déployer le dépôt après le transfert.

Avant de placer quoi que ce soit, la restauration teste l'ouverture de l'image assemblée avec la clé de disque de la configuration. Un échec ne place rien et garde le téléchargement en attente pour une nouvelle tentative. `--allow-unopenable` place une image antérieure à un changement de la clé de disque.

Les secrets stockés dans Rediacc ne reviennent pas avec une restauration : omettez `--up`, redéfinissez-les avec `rdc repo secret set <repo> --key <KEY> --value - --current ""`, puis démarrez le dépôt avec `rdc repo up <repo>`. Voir [Secrets de dépôt](/fr/docs/repositories-secrets).

| Option | Effet |
|------|--------|
| `--from <storeId>` | Lire un seul magasin nommé, sans repli. Voir [Destinations de sauvegarde](/fr/docs/backup-destinations) |
| `--any-stream` | Avec `--at`, lister aussi les sauvegardes des forks et des autres machines, et demander laquelle utiliser. Sans terminal, la commande s'arrête en affichant la liste, et avec un identifiant d'instantané l'option confirme qu'un autre dépôt est voulu |
| `--path <file-or-dir>` | Restaurer uniquement ce chemin, avec `--at` |
| `--to <dir>` | Avec `--path`, l'endroit où le placer |
| `--no-seed` | Récupérer chaque chunk depuis le magasin, ce qui prouve que le magasin est lisible |
| `--salvage` | Continuer au-delà des chunks perdus, avec `--as`. Voir [Vérification et réparation](/fr/docs/backup-restore-verify) |

Le [stockage de configuration](/fr/docs/config-storage) restitue la clé de disque sur une machine neuve.

Une sauvegarde ne s'ouvre qu'avec la clé de disque de son dépôt, et le compte ne la détient jamais sous une forme lisible. La clé de disque se trouve dans la configuration du poste de travail qui a créé le dépôt.

- **Avec le stockage de configuration.** Exécutez `rdc auth login`, puis `rdc vault enable`, ajoutez la nouvelle machine et restaurez. Une clé de déverrouillage ou le code de récupération ouvre le stockage.
- **Sans lui.** Copiez le fichier de configuration de l'ancien poste de travail, ou une sauvegarde de ce fichier, dans le répertoire de configuration et désignez-le avec `--config <name>`. S'il ne reste aucune copie, personne ne peut ouvrir les sauvegardes. `rdc vault enable` évite cette situation, à condition d'avoir été exécuté avant la perte.

## Rétention

Le serveur élague les instantanés selon une politique de rétention par lignée de dépôt. Déclarez-en une avec `rdc backup retention set my-app --keep-daily 7 --keep-weekly 4`. Les règles, les aperçus et la suppression différée sont décrits dans [Rétention et stockage](/fr/docs/backup-restore-retention).

## Stockage de sauvegarde hébergé

La page Stockage du portail, à `/account/backup-storage`, affiche l'utilisation du stockage de sauvegarde hébergé par rapport au quota du forfait et les dépôts qui l'utilisent. Une machine sous licence gratuite n'a pas de sauvegarde hébergée. Au-delà du quota, les sauvegardes existantes sont conservées et les nouveaux envois sont bloqués jusqu'à ce que l'utilisation baisse ou que le forfait grandisse.

## Dans cette section

- [Instantanés](/fr/docs/backup-restore-snapshots) : fonctionnement, coût et limites.
- [Instantanés à froid](/fr/docs/backup-restore-cold) : exécutions cohérentes au niveau applicatif.
- [Copies de machine à machine](/fr/docs/backup-restore-machine-copy) : push, pull et migration.
- [Rétention et stockage](/fr/docs/backup-restore-retention) : politique, suppression différée, utilisation.
- [Vérification et réparation](/fr/docs/backup-restore-verify) : échelle de vérification, contrôle de la clé de disque, récupération.
- [Sauvegardes de niveau critique](/fr/docs/backup-restore-critical) : objectifs, hooks, taille des cellules.
- [Sauvegardes planifiées](/fr/docs/backup-restore-schedules) : stratégies et minuteurs.

## Voir aussi

- [Destinations de sauvegarde](/fr/docs/backup-destinations)
- [Téléchargement de sauvegarde](/fr/docs/backup-download)
- [Nettoyage](/fr/docs/pruning)
