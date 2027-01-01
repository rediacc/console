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
sourceHash: "a0edcb303573dd26"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Copies de machine à machine

`rdc repo push` et `rdc repo pull` copient un dépôt chiffré entre deux machines déjà présentes dans la configuration, par SSH. La copie elle-même ne fait intervenir aucun serveur de compte ni aucun stockage cloud. Les deux commandes nécessitent une licence de dépôt valide, et une Licence gratuite suffit ([Ce dont chaque opération a besoin](/fr/docs/subscription-licensing-operations)). Pour un historique à un instant donné, utilisez plutôt les [instantanés](/fr/docs/backup-restore-snapshots).

Chaque commande agit sur un seul dépôt, désigné par une référence (`name`, `name:tag` ou `name@machine`). Il n'existe pas de forme pour tous les dépôts.

## Un fork sur une autre machine

```bash
rdc repo fork my-app --tag staging --to server-1 --up
```

Cette commande crée un fork temporaire, l'envoie vers `server-1`, le supprime de la première machine et démarre la copie sur l'autre machine. La configuration l'enregistre sous le nom `my-app-server-1:staging`. Sans `--up`, la copie n'est pas démarrée.

- L'original continue de fonctionner et n'est pas modifié.
- Toutes les données de l'application suivent, y compris les mots de passe stockés. Les limites de ressources aussi.
- Après une interruption, relancez la même commande. Elle reprend là où elle s'est arrêtée.

Si `server-1` n'a pas de domaine, la copie n'a pas d'adresse publique. Pour lui en donner une :

```bash
rdc machine infra set server-1 --base-domain example.com
rdc machine infra push server-1
rdc repo up my-app-server-1:staging
```

## Push

```bash
rdc repo push my-app --to server-1
```

L'image est copiée avec le même GUID : il s'agit donc d'une sauvegarde ou d'une migration, pas d'un fork. Pour une copie indépendante, [créez un fork sur l'autre machine](#a-fork-on-another-machine). Le premier envoi transporte l'image entière. Les envois suivants n'envoient que les blocs modifiés par rapport à une image de base conservée, sans option. La copie arrive comme un artefact de sauvegarde, pas comme un dépôt en cours d'exécution. Transformez-la en dépôt avec :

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

1. Démontez le dépôt s'il est monté. Pull refuse de remplacer un dépôt en cours d'utilisation, y compris un dépôt basé sur un répertoire.
2. Exécutez le pull. `--from-machine`, `--force`, `--bwlimit`, `--delta-base` et `--strategy` correspondent à push.
3. Passez `--up` pour monter et déployer dans la même commande, ou exécutez ensuite `rdc repo up`.

## Quand la copie à la destination est peut-être plus récente

Un push ou un pull ne remplace la copie à sa destination que si cette copie est un état antérieur de ce qui est envoyé. Tout rafraîchissement ordinaire en est un, et rien n'est demandé.

| La copie à la destination | Ce qui se passe |
|-----------------------------|--------------|
| Correspond à ce qu'un transfert précédent depuis ici y a laissé | Remplacée |
| Y a été utilisée depuis, ou autre chose a été mis à sa place | Le transfert est refusé avant que quoi que ce soit soit envoyé, même avec `--force` |
| Rien ne prouve laquelle est la plus ancienne | Mise de côté, et le transfert se poursuit |

Le résultat du transfert nomme une copie qui a été mise de côté, avec sa taille et sa dernière écriture. Elle reste là jusqu'à ce qu'une personne la supprime. `rdc machine health` la signale, et signale aussi les transferts refusés, avec le code de sortie 1 tant que personne n'a tranché. Sur la machine qui détient la copie, la commande suivante affiche chacune d'elles avec les commandes qui la rétablissent ou la suppriment :

```bash
sudo renet repository put-aside --list
```

Le premier transfert après une mise à jour peut mettre une copie de côté une fois, parce qu'aucun transfert antérieur n'a laissé de trace. Une seule copie est conservée pour chaque dépôt. Quand il y a un doute sur une deuxième, le transfert est refusé.

Démarrer une instance de secours compte comme une utilisation, et le push suivant vers elle est refusé. Pour essayer une instance de secours, forkez la copie sur place et démarrez le fork.

Une écriture compte par son horodatage. rdc ne voit pas une écriture qui redonne à un fichier d'un dépôt basé sur un répertoire exactement son ancien horodatage, comme peuvent le faire `rsync --inplace -t` ou un conteneur VeraCrypt.

Un pull ne vérifie pas d'abord l'espace libre. Sur la machine qui récupère, il lui faut un espace pouvant aller jusqu'à la taille du dépôt. Quand le disque se remplit, le pull échoue, ce qu'il a récupéré est supprimé, et la copie qui s'y trouve reste telle qu'elle était.

C'est le rdc qui lance le transfert qui en décide : chaque ordinateur et chaque tâche qui fait un push a donc besoin d'un rdc à jour.

## Voir ce qu'un push a laissé

```bash
rdc repo list --machine server-1
```

La copie apparaît sous son propre nom. Une seconde ligne avec un GUID brut est l'image de base conservée qui rend l'envoi suivant incrémentiel. `rdc backup list --machine <machine>` ne lit que les dossiers `hot/` et `cold/` des exécutions planifiées, il n'affiche donc pas une copie envoyée.

## Migrer

```bash
rdc repo migrate my-app@server-1 --to server-2
```

La migration transfère en deux phases, une copie en bloc pendant que le dépôt tourne et un bref arrêt pour le delta. Elle déplace le dépôt : plus rien ne tourne ensuite sur l'ancienne machine. Son disque y est conservé au moins 7 jours, ou avec `--keep-source` jusqu'à ce qu'une personne le supprime. Voir [l'ancien disque](/fr/docs/repositories-migrate#the-old-disk). Push laisse la source intacte.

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
