---
title: "Destinations de sauvegarde"
description: "Envoyez chaque stratégie de sauvegarde vers plusieurs magasins, restaurez depuis le magasin qui détient le meilleur instantané et lisez une ligne d'état par destination."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: fr
sourceHash: "b01b885de3164b32"
sourceCommit: "ca087e2d584b89f26a36ed19fba9705c57671b42"
---

# Destinations de sauvegarde

Une stratégie de sauvegarde peut écrire dans plusieurs magasins. Chaque destination est un point de reprise distinct, avec son propre instantané et sa propre ligne d'état, de sorte qu'un magasin défaillant n'abîme jamais les autres. Tous les magasins appartiennent à un même compte.

## Magasins

Chaque abonnement dispose d'un magasin nommé `home`, dans lequel écrit une destination qui ne nomme aucun magasin. Deux autres types peuvent être enregistrés.

- `hosted-r2` : une seconde région hébergée. L'enregistrement demande un identifiant et la région.
- `customer-s3` : un bucket sur S3, RustFS ou tout service compatible S3. L'enregistrement demande un identifiant, le point de terminaison HTTPS, le bucket, la région de signature (par défaut `us-east-1`) et une paire de clés d'accès.

Une machine ne détient jamais les clés d'un bucket client, seulement des URL de courte durée pour un magasin.

L'enregistrement est un appel d'API du compte, pas une commande `rdc` : `POST /backups/stores` enregistre, `GET /backups/stores` liste et `DELETE /backups/stores/<id>` retire. Les modifications exigent un token d'API ayant la portée `backup:manage`, créé par un propriétaire ou un administrateur actuel de l'organisation, et le listage exige `backup:read`. Chaque modification est auditée, et aucun listage n'affiche de secret.

Le serveur vérifie un magasin avant de l'accepter. Les magasins qui n'appliquent pas les sommes de contrôle sont refusés, un point de terminaison doit utiliser HTTPS sur le port 443 et ne doit pas se trouver dans un réseau interne, et un magasin qui refuse une suppression est enregistré avec le nettoyage désactivé. Enregistrer un identifiant existant renouvelle ses identifiants d'accès. Un magasin ne peut pas être retiré tant qu'une destination activée le nomme, et `home` ne peut pas être retiré.

Le forfait limite le nombre de magasins, `home` compris : 1 avec la licence gratuite, 2 avec le forfait Gratuit, 3 avec Professional, 5 avec Business et 10 avec Enterprise.

## Nommer le magasin d'une destination

```bash
rdc backup strategy set daily --destination primary
rdc backup strategy set daily --destination offsite --target office-rustfs
```

`--target <storeId>` exige `--destination` et vaut `home` par défaut. Deux destinations activées d'une même stratégie ne peuvent pas nommer le même magasin, et un magasin non enregistré est refusé avec la liste des identifiants enregistrés.

Chaque exécution planifiée prend un instantané par destination activée, dans l'ordre de déclaration. Une destination en échec ne fait pas sauter la suivante, et l'exécution se termine tout de même avec un code non nul. `--replicate-from <storeId>` fait d'une destination une réplique que le serveur du compte remplit à partir d'un autre magasin, de sorte que la machine n'y envoie rien.

## Restaurer depuis un magasin

`backup restore`, `backup browse --at` et `backup download --store` acceptent `--from <storeId>`.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id>
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id> --from office-rustfs
```

Sans `--from`, le serveur du compte classe les magasins qui détiennent la lignée, celui dont l'instantané le plus récent a passé sa dernière vérification en premier. La commande commence par celui-là et passe au suivant lorsque l'échec vient du magasin : une erreur du serveur, une autorisation refusée ou un point de terminaison qui ne répond pas. Un instantané absent, expiré ou corrompu se présente de la même façon partout, c'est donc cette erreur qui est affichée. Avec `--from`, seul ce magasin est lu. Si le classement est illisible, `home` est utilisé.

## État par destination

`rdc backup status` affiche une ligne par destination : le magasin, sa dernière exécution et son résultat, son instantané le plus récent, le résultat de la dernière vérification et si le nettoyage est activé. L'instantané le plus récent est celui de n'importe quel dépôt de la machine ; deux colonnes de plus nomment donc des dépôts précis : `stopped` liste ceux dont la sauvegarde propre est en retard, et `noBackup` ceux qui n'ont pas de sauvegarde à eux. Une sauvegarde arrêtée termine la commande avec le code de sortie 1. Une sauvegarde absente ne le fait pas, car une planification peut écarter un dépôt exprès. Un magasin sur lequel le compte ne peut pas faire de rapport affiche `-`, et la détection des exécutions manquées s'applique par magasin.

## Quota et nettoyage

Les magasins hébergés comptent dans le quota du forfait selon les octets uniques réellement stockés, affichés par `rdc backup usage`. Les octets d'un bucket client ne sont pas comptés, mais les métadonnées conservées pour lui sont mesurées comme celles d'un magasin hébergé.

Un magasin dont le nettoyage est désactivé conserve tous les objets. Les instantanés expirés cessent d'être proposés à la restauration, et le bucket grossit jusqu'à ce que le même identifiant soit de nouveau enregistré avec des clés autorisées à supprimer.

## Voir aussi

- [Sauvegarde et restauration](/fr/docs/backup-restore)
- [Rétention et stockage](/fr/docs/backup-restore-retention)
- [Sauvegardes planifiées](/fr/docs/backup-restore-schedules)
