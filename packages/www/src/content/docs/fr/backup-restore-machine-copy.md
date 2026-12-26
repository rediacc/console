---
title: "Copies de machine à machine"
description: "Envoyez un dépôt vers une autre machine, récupérez-le, listez ce qu'un envoi a laissé et migrez un dépôt entre machines."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.3
language: fr
sourceHash: "5dd0a8dd9f858783"
sourceCommit: "bbb25e931145d48e56ff90f5c1510e65aa8847a5"
---

# Copies de machine à machine

`rdc repo push` et `rdc repo pull` copient un dépôt chiffré entre deux machines déjà présentes dans la configuration, par SSH. La copie elle-même ne fait intervenir aucun serveur de compte ni aucun stockage cloud. Les deux commandes nécessitent une licence de dépôt valide, et une Licence gratuite suffit ([Ce dont chaque opération a besoin](/fr/docs/subscription-licensing-operations)). Pour un historique à un instant donné, utilisez plutôt les [instantanés](/fr/docs/backup-restore-snapshots).

Chaque commande agit sur un seul dépôt, désigné par une référence (`name`, `name:tag` ou `name@machine`). Il n'existe pas de forme pour tous les dépôts.

## Push

```bash
rdc repo push my-app --to server-1
```

L'image est copiée avec le même GUID : il s'agit donc d'une sauvegarde ou d'une migration, pas d'un fork. Pour une copie indépendante, exécutez d'abord `rdc repo fork` et envoyez le fork. Le premier envoi transporte l'image entière. Les envois suivants n'envoient que les blocs modifiés par rapport à une image de base conservée, sans option. La copie arrive comme un artefact de sauvegarde, pas comme un dépôt en cours d'exécution. Transformez-la en dépôt avec :

```bash
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

| Option | Effet |
|--------|--------|
| `--to <remote>`, `--to-machine <machine>` | Destination. Un nom de stockage est refusé |
| `--provision <provider>` | Créer la cible via un fournisseur cloud si elle manque |
| `--checkpoint` | Non accepté dans cette version. L'application démarre à partir de son disque |
| `--force` | Remplacer une sauvegarde existante |
| `--bwlimit <limit>` | Plafond de transfert, comme `10M` |
| `--delta-base <guid>`, `--strategy <auto\|physical\|shared>` | Choisir explicitement l'image de base ou la stratégie de delta par blocs |

## Pull

```bash
rdc repo pull my-app --from server-1 --up
```

1. Démontez le dépôt s'il est monté. Pull refuse d'écraser un dépôt monté, sauf ceux basés sur un répertoire.
2. Exécutez le pull. `--from-machine`, `--force`, `--bwlimit`, `--delta-base` et `--strategy` correspondent à push.
3. Passez `--up` pour monter et déployer dans la même commande, ou exécutez ensuite `rdc repo up`.

## Voir ce qu'un push a laissé

```bash
rdc repo list --machine server-1
```

La copie apparaît sous son propre nom. Une seconde ligne avec un GUID brut est l'image de base conservée qui rend l'envoi suivant incrémentiel. `rdc backup list --machine <machine>` ne lit que les dossiers `hot/` et `cold/` des exécutions planifiées, il n'affiche donc pas une copie envoyée.

## Migrer

```bash
rdc repo migrate my-app@server-1 --to server-2
```

La migration transfère en deux phases, une copie en bloc pendant que le dépôt tourne et un bref arrêt pour le delta. Elle déplace le dépôt : les images sources sont donc supprimées ensuite. Passez `--keep-source` pour les conserver. Push laisse la source intacte.

| Option | Effet |
|--------|--------|
| `--provision <provider>` | Créer la cible via un fournisseur comme `hetzner` ou `linode` |
| `--checkpoint` | Non accepté dans cette version. L'application démarre à partir de son disque |
| `--skip-dns` | Ne pas mettre à jour les enregistrements DNS |
| `--bwlimit`, `--delta-base`, `--strategy` | Comme pour push |

## Voir aussi

- [Sauvegarde et restauration](/fr/docs/backup-restore)
- [Téléchargement de sauvegarde](/fr/docs/backup-download)
- [Dépôts](/fr/docs/repositories)
