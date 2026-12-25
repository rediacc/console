---
title: "Téléchargement de sauvegarde"
description: "Copiez l'image chiffrée d'un dépôt vers un répertoire local ou un disque externe, gardez un fichier par instantané, ou reconstruisez-la depuis le magasin de sauvegarde sans machine."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: fr
sourceHash: "081d4435f059ca03"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Téléchargement de sauvegarde

`rdc backup download` conserve une copie de l'image chiffrée d'un dépôt dans un répertoire local ou sur un disque externe. La copie est le même texte chiffré que celui qui se trouve sur la machine, et la clé de disque qui l'ouvre reste dans la configuration : l'[enrôlement au stockage de configuration](/fr/docs/config-storage) est donc le moyen de la conserver en sûreté. Sans la clé de disque, l'image ne peut pas être ouverte.

## Télécharger depuis une machine

```bash
rdc backup download mail@prod --to /mnt/usb
```

1. Montez le disque. `--to` doit être un répertoire existant et accessible en écriture, il n'est jamais créé.
2. Exécutez la commande. Chaque exécution prend temporairement un instantané du dépôt, envoie les différences avec rsync et compare un sha256 avec l'instantané de la machine.
3. Trouvez l'image à `<machine>/<name>.<tag>.<time>.img`, avec un fichier `.state.json` à côté.

Chaque exécution écrit son propre fichier : les copies antérieures sont conservées. Pour économiser du transfert et de l'espace, ajoutez `--update` : l'exécution transforme alors la copie antérieure la plus récente en nouvel instantané par delta rsync, et la cible a besoin de la place d'une copie, pas de deux. L'ancienne copie n'existe plus ensuite, et la sortie nomme les deux instantanés. `--update <file>` choisit une autre copie. L'espace libre est vérifié d'abord.

Options utiles : `--all -m <machine>` copie chaque dépôt grand de la machine (`--include-forks` ajoute les forks), `--bwlimit <rate>` plafonne la bande passante (`100Mbps`, `12.5M`), `--checkpoint` fige d'abord le dépôt, `--retries <n>` définit le nombre de nouvelles tentatives après un échec réseau (3 par défaut), `--skip-verify` saute la comparaison sha256 et `--skip-space-check` avertit au lieu de refuser lorsque l'espace libre peut être insuffisant.

### Exécutions interrompues

Le fichier d'état enregistre `status`, qui reste `incomplete` (inutilisable) jusqu'à ce qu'une exécution soit vérifiée. Après une interruption, relancez la même commande. Seules les différences sont envoyées, et elle se termine avec le code 0 une fois le statut `complete`.

### Prérequis et disques

Le transfert exige rsync 3.1.3 ou plus récent en local, sans repli sur SFTP. Sous macOS, exécutez `brew install rsync`, car l'openrsync fourni ne peut pas le faire. Sous Windows, installez MSYS2 avec rsync, ou utilisez l'application de bureau. FAT32 ne peut pas contenir un fichier de plus de 4 Gio, et l'exécution est refusée. exFAT sans prise en charge des fichiers creux stocke la taille apparente complète.

## Télécharger depuis le magasin de sauvegarde

```bash
export REDIACC_TOKEN=<api-token>
rdc backup download mail --store --to /mnt/usb
rdc backup download mail --store --to /mnt/usb --at 2026-10-01T00:00:00Z
```

`--store` reconstruit l'image à partir du magasin de chunks sans aucune machine. Elle prend exactement un nom de dépôt et aucune des options de téléchargement depuis une machine ci-dessus, car la récupération depuis le magasin vérifie chaque chunk et reprend d'elle-même.

- **Token.** `REDIACC_TOKEN` exige les portées `backup:read` et `backup:restore`. Une connexion de la CLI ne porte jamais `backup:restore` : créez le token sur la page API Tokens du portail, dans une équipe, en tant que propriétaire ou administrateur de l'organisation.
- **Instantané.** Le plus récent du dépôt nommé est récupéré. Un fork a ses propres instantanés, désignez-le donc par `name:tag`. `--at <time|snapshot>` en choisit un autre, et `--from <storeId>` lit un [magasin](/fr/docs/backup-destinations) précis.
- **Script.** Quand des sauvegardes du dépôt proviennent de deux machines et que `rdc` ne peut pas savoir laquelle est visée, un script est refusé. Nommez la machine une fois, sous la forme `mail@<machine>`, et la même commande fonctionne chaque nuit. Pour une machine absente de la configuration, le refus affiche un code à utiliser à la place de son nom.
- **Reprise.** Une récupération interrompue conserve la copie partielle, et la même commande continue.

L'image est écrite dans `<dir>/<name>.<tag>.<snapshot>.img`. `<snapshot>` est l'heure UTC et l'identifiant court de l'instantané : chaque instantané garde donc son propre fichier, et un téléchargement n'en modifie jamais un autre. Hors de Linux, elle reste chiffrée et ne peut pas être ouverte localement : envoyez-la vers une machine Linux avec `rdc backup upload`.

Pour économiser du transfert et de l'espace, `--update <file>` transforme une image plus ancienne du même répertoire en l'instantané récupéré. L'ancienne image n'existe plus ensuite, et la sortie nomme les deux instantanés.

## Renvoyer une copie

```bash
rdc backup upload /mnt/usb/prod/mail.latest.20261001T030000Z.img --to prod --as mail-copy --up
```

`rdc backup upload` envoie une image téléchargée vers une machine et l'enregistre comme un nouveau dépôt. Le transfert reprend après une interruption, et la machine vérifie le sha256 et confirme que l'image est un dépôt chiffré valide avant de la placer. Le fichier d'état situé à côté de l'image fournit la clé de disque, ou `--from-repo <name>` désigne le dépôt qui la fournit lorsque le fichier est perdu. Autres options : `--as <name>` nomme le dépôt, `--datastore <name>` choisit le datastore, `--up` le démarre, `--bwlimit` et `--retries` correspondent au téléchargement, et `--skip-verify` saute la comparaison sha256.

Une image envoyée ramène les données propres du client. Sa première licence n'attend jamais à cause du nombre de machines, même si le dépôt démarre des jours plus tard ou depuis un autre ordinateur avec la même configuration. Si le compte ne connaît pas le dépôt dont l'image a été copiée, la licence compte comme un nouveau travail, et `rdc` le signale avant le transfert. Un `rdc` plus ancien qui modifie la configuration avant cette première licence perd l'origine, et la licence compte alors comme un nouveau travail : mettre d'abord à jour chaque `rdc` qui utilise la configuration.

## Instantanés de transfert périmés

Un transfert tué brutalement peut laisser son instantané derrière lui. `rdc machine prune <machine>` le supprime (`--dry-run` liste d'abord).

## Voir aussi

- [Sauvegarde et restauration](/fr/docs/backup-restore)
- [Copies de machine à machine](/fr/docs/backup-restore-machine-copy)
- [Nettoyage](/fr/docs/pruning)
