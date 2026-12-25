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
sourceHash: "d9a509cf877e79ad"
sourceCommit: "0eb7a1dfb98a45a151eee6938f761aa536c07264"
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

1. Lisez la politique en vigueur et son origine avec `rdc backup retention my-app`.
2. Exécutez `preview` pour voir ce que le prochain passage supprimerait et l'espace qu'il libérerait. Rien n'est supprimé.
3. Exécutez `set` avec au moins une règle. `set` remplace toutes les règles : passez donc la politique entière à chaque fois, et `set` sans règle est refusé.
4. Exécutez `clear` pour revenir à la valeur par défaut. Cela ne signifie jamais ne rien conserver, ni tout conserver.

| Règle | Conserve |
|------|-------|
| `--keep-last <n>` | Les instantanés les plus récents |
| `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly <n>` | L'instantané le plus récent de chacune de ces périodes |
| `--keep-within <duration>` | Tous les instantanés compris dans cette durée avant le plus récent du flux, comme `24h` |
| `--stream <id>` | Applique la politique à un seul flux |

Une stratégie peut porter la politique de ses dépôts : `rdc backup strategy set daily --retention last=7,daily=7,weekly=4,monthly=6`, et `--retention none` la retire. Les instantanés qui réussissent leurs vérifications sont aussi protégés, voir [Vérification et réparation](/fr/docs/backup-restore-verify).

Un seul instantané se supprime avec `rdc backup snapshots delete my-app <snapshot-id>`, et les données qu'il était seul à utiliser sont libérées par la prochaine collecte des déchets. Un instantané d'un fork est refusé sous le nom de son application : nommez donc le fork, sous la forme `my-app:test`. Quand le dépôt d'un instantané n'est plus dans la configuration, c'est une personne qui le supprime dans un terminal en saisissant son identifiant. Il en va de même pour `rdc backup purge --lineage <id>` quand il ne reste que des forks de l'application.

## Destruction différée

```bash
rdc backup immutability show
rdc backup immutability set 7
rdc backup undelete <snapshot-id>
```

Avec une fenêtre de `D` jours (0 à 30), la suppression d'un instantané, la purge d'un dépôt (`rdc backup purge`) et une modification de rétention qui conserve moins attendent toutes `D` jours, et peuvent être annulées jusque-là avec `undelete` ou `purge --cancel`. Un instantané supprimé continue de se restaurer pendant l'attente, et le propriétaire et les administrateurs sont prévenus aussitôt. Une modification qui conserve plus s'applique immédiatement. Les octets sont supprimés `D + 7` jours après la demande.

Limites : le serveur du compte applique la fenêtre, pas le magasin d'objets, il ne s'agit donc pas d'un stockage WORM. Elle ne protège pas contre un propriétaire ou un administrateur qui attend la fin du délai, ni contre la perte du stockage lui-même lorsqu'il n'y a qu'une seule destination.

## Stockage actif et en attente

`rdc backup usage` indique deux chiffres. L'actif est ce que les instantanés conservés peuvent restaurer, et lui seul compte dans le quota du forfait. L'en attente est un stockage que plus aucun instantané conservé ne nomme, gardé pendant un délai de grâce de 7 jours avant suppression et non facturé.

Le stockage en attente est plafonné à deux fois le quota de l'offre. Au-delà du plafond, un flux qui a validé il y a moins de 60 minutes se voit refuser un nouvel envoi jusqu'à ce qu'il se vide, et l'exécution compte comme un objectif manqué. Un flux qui s'exécute toutes les heures ou plus lentement n'est jamais refusé. `rdc backup reconcile --check` compare le registre des octets stockés avec le magasin et se termine avec le code 1 en cas de différence.

## Voir aussi

- [Sauvegarde et restauration](/fr/docs/backup-restore)
- [Nettoyage](/fr/docs/pruning)
- [Destinations de sauvegarde](/fr/docs/backup-destinations)
