---
title: "Rétention et stockage des sauvegardes"
description: "Déclarez la quantité d'historique d'instantanés à conserver, différez les demandes destructrices et lisez le stockage actif et en attente."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.4
language: fr
sourceHash: "5ef695053596d4e2"
sourceCommit: "2b7e2262646f40d6290054e42390a0b76cbdde64"
---

# Rétention et stockage des sauvegardes

Le serveur applique la rétention sur le magasin de chunks : aucun nettoyage côté client n'est donc nécessaire. Une politique appartient à une lignée de dépôt : un dépôt et ses forks partagent un même historique, et une politique définie sur le nom couvre toute la famille. Chaque flux de sauvegarde (un dépôt sur une machine) est aussi protégé séparément, de sorte que la rétention ne supprime jamais les instantanés les plus récents d'un flux ni son ancre actuelle, et qu'un fork qui élague son historique ne peut pas consommer le plancher d'un autre flux.

Sans politique déclarée, une valeur par défaut du serveur ou du forfait s'applique.

## Déclarer une politique

```bash
rdc backup retention my-app
rdc backup retention preview my-app
rdc backup retention set my-app --keep-daily 7 --keep-weekly 4 --keep-monthly 6
rdc backup retention set my-app --stream <stream-id> --keep-last 3
rdc backup retention clear my-app
```

1. Lisez la politique en vigueur et son origine avec `rdc backup retention my-app`. Sans nom, la commande ne liste que les politiques qui ont été définies, une application et ses forks sur une ligne.
2. Exécutez `preview` pour voir ce que le prochain passage supprimerait et l'espace qu'il libérerait. Rien n'est supprimé.
3. Exécutez `set` avec au moins une règle. `set` remplace toutes les règles : passez donc la politique entière à chaque fois, et `set` sans règle est refusé.
4. Exécutez `clear` pour revenir à la valeur par défaut. La valeur par défaut s'applique alors, et elle supprime aussi les sauvegardes plus anciennes. Avec une fenêtre de suppression différée, le changement peut prendre effet plus tard.

| Règle | Conserve |
|------|-------|
| `--keep-last <n>` | Les instantanés les plus récents |
| `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly <n>` | L'instantané le plus récent de chacune de ces périodes |
| `--keep-within <duration>` | Tous les instantanés compris dans cette durée avant le plus récent du flux, comme `24h` |
| `--stream <id>` | Applique la politique à un seul flux |

Une stratégie peut porter la politique de ses dépôts : `rdc backup strategy set daily --retention last=7,daily=7,weekly=4,monthly=6`, et `--retention none` la retire. La politique est envoyée aux applications que la stratégie couvre elle-même. Une stratégie qui ne couvre qu'un fork ne définit aucune politique, car un fork partage l'historique de son application. Pour la même raison, une politique sur une application supprime aussi les anciennes sauvegardes de ses forks.

Lorsque deux stratégies avec des politiques différentes couvrent la même application, aucune des deux politiques n'est envoyée, et `rdc backup schedule` nomme les deux stratégies. Donnez-leur le même `--retention`, retirez l'application de l'une d'elles, ou définissez une politique pour l'application elle-même avec `retention set`. Une politique déjà en vigueur le reste jusque-là, et `rdc backup retention clear my-app` revient à la valeur par défaut.

Les instantanés les plus récents qui ont réussi une vérification sont aussi protégés, voir [Vérification et réparation](/fr/docs/backup-restore-verify).

Un seul instantané se supprime avec `rdc backup snapshots delete my-app <snapshot-id>`. Les données qu'il était seul à utiliser sont supprimées 7 jours après le délai de [destruction différée](#delayed-destruction). Un instantané d'un fork est refusé sous le nom de son application : nommez donc le fork, sous la forme `my-app:test`. Quand le dépôt d'un instantané n'est plus dans la configuration, c'est une personne qui le supprime dans un terminal en saisissant son identifiant.

## Après la suppression d'un dépôt

| Supprimé | Ses sauvegardes cloud |
|---------|-------------------|
| Une application, par une personne qui l'approuve avec une clé d'accès | Elles restent telles quelles jusqu'à 7 jours après que la machine a libéré le disque, ou jusqu'à la fin du délai de [destruction différée](#delayed-destruction) si elle est plus tardive. Ensuite, les 3 instantanés les plus récents de chaque flux sont conservés 90 jours, puis ils expirent |
| Une application, par un script ou une IA, ou sans cette approbation | Elles restent et comptent dans le quota du forfait, jusqu'à ce qu'une personne les supprime |
| Une application, avec `rdc repo delete my-app --now --purge-backups` | Elles sont toutes supprimées à la fin du délai, celles de ses forks aussi. Seule une personne peut le faire. Dans un script, l'application est supprimée, ses sauvegardes restent, et la commande se termine par une erreur qui indique la commande avec laquelle une personne peut les supprimer |
| Un fork | Elles restent et comptent dans le quota du forfait, jusqu'à ce qu'une personne les supprime ou que la politique de rétention de l'application les retire |

La machine garde le disque d'une application au moins 7 jours, ou pas du tout avec `--now`.

Les instantanés d'un fork supprimé sont stockés avec ceux de son application. Une personne les supprime un par un, comme ci-dessus. `rdc backup purge my-app` les supprime tous ensemble, avec toutes les sauvegardes de l'application, à la fin du délai de destruction différée.

### L'application est déjà supprimée

Après une suppression avec `--now`, `rdc backup purge my-app` fonctionne encore. Après toute autre suppression, le nom de l'application n'est plus dans la configuration : ses sauvegardes se suppriment donc avec son identifiant :

```bash
rdc backup purge --lineage <id>
```

1. Reprenez la commande avec l'identifiant dans la sortie de la suppression, ou exécutez `rdc backup purge my-app`, qui l'indique. `rdc backup usage` liste aussi les identifiants.
2. Saisissez l'identifiant une nouvelle fois quand la commande le demande.
3. Pour annuler avant la fin du délai, exécutez la même commande avec `--cancel`.

Quand des forks de l'application sont encore dans la configuration, leurs sauvegardes sont supprimées aussi, et seule une personne dans un terminal peut le faire. Sans ses sauvegardes, une application peut encore être rétablie avec `rdc repo undelete` tant que sa machine garde le disque.

## Destruction différée

```bash
rdc backup immutability show
rdc backup immutability set 7
rdc backup undelete <snapshot-id>
```

Avec une fenêtre de `D` jours (0 à 30, 7 par défaut), la suppression d'un instantané, la purge d'un dépôt (`rdc backup purge`) et une modification de rétention qui conserve moins attendent toutes `D` jours, et peuvent être annulées jusque-là avec `undelete` ou `purge --cancel`. Un instantané supprimé continue de se restaurer pendant l'attente, et le propriétaire et les administrateurs sont prévenus aussitôt. Une modification qui conserve plus s'applique immédiatement. Une purge supprime les données à la fin de la fenêtre. Après la suppression d'un instantané ou une modification qui conserve moins, les données sont supprimées `D + 7` jours après la demande.

Limites : le serveur du compte applique la fenêtre, pas le magasin d'objets, il ne s'agit donc pas d'un stockage WORM. Elle ne protège pas contre un propriétaire ou un administrateur qui attend la fin du délai, ni contre la perte du stockage lui-même lorsqu'il n'y a qu'une seule destination.

## Stockage actif et en attente

`rdc backup usage` indique deux chiffres. L'actif est ce que les instantanés conservés peuvent restaurer, et lui seul compte dans le quota du forfait. L'en attente est un stockage que plus aucun instantané conservé ne nomme, gardé pendant un délai de grâce de 7 jours avant suppression et non facturé.

Le stockage en attente est plafonné à deux fois le quota du forfait. Au-delà du plafond, un flux qui a validé il y a moins de 60 minutes se voit refuser un nouvel envoi jusqu'à ce qu'il se vide, et l'exécution manque son [objectif de protection](/fr/docs/backup-restore-critical). Un flux qui s'exécute toutes les heures ou plus lentement n'est jamais refusé. `rdc backup reconcile --check` compare le registre des octets stockés avec le magasin et se termine avec le code 1 en cas de différence.

## Voir aussi

- [Sauvegarde et restauration](/fr/docs/backup-restore)
- [Nettoyage](/fr/docs/pruning)
- [Destinations de sauvegarde](/fr/docs/backup-destinations)
