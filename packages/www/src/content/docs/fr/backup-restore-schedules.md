---
title: "Sauvegardes planifiées"
description: "Définissez des stratégies de sauvegarde nommées, liez-les à des machines, déployez-les sous forme de planifications sur la machine et lancez, inspectez ou annulez des sauvegardes."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.7
language: fr
sourceHash: "936f111711ac67ed"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Sauvegardes planifiées

Une stratégie est une planification nommée avec un mode de sauvegarde, une limite de bande passante facultative, des filtres de dépôts et une politique de rétention. Les stratégies sont liées à des machines, et un déploiement transforme celles qui sont liées en minuteurs planifiés sur la machine.

Une configuration courante est une stratégie à chaud horaire pour chaque dépôt original, plus une stratégie à froid hebdomadaire pour les dépôts qui ont besoin d'[instantanés cohérents au niveau applicatif](/fr/docs/backup-restore-cold). Les cellules partagées ne sont stockées qu'une fois.

## Définir une stratégie

```bash
rdc backup strategy set hourly-hot --destination hosted --cron "0 * * * *" --mode hot --bwlimit 20M --enable
rdc backup strategy set weekly-cold --destination hosted --cron "15 3 * * 0" --mode cold --include orders,mail --enable
```

| Option | Effet |
|--------|--------|
| `--destination <name>` | Un libellé pour la destination. Ajoutez `--target <storeId>` pour choisir un magasin, voir [Destinations de sauvegarde](/fr/docs/backup-destinations) |
| `--cron <expression>` | Planification, comme `"0 2 * * *"` |
| `--mode <hot\|cold>` | Mode de sauvegarde |
| `--bwlimit`, `--read-bwlimit`, `--cpu-limit` | Plafonds d'envoi, de lecture disque et de CPU. `none` efface les deux derniers |
| `--include <repos>`, `--exclude <repos>` | Filtres séparés par des virgules. En définir un efface l'autre, et `none` efface un filtre |
| `--include-forks`, `--no-include-forks` | Sauvegarder aussi les forks de chaque dépôt couvert par la stratégie. Désactivé par défaut |
| `--retention <spec>` | Par exemple `last=7,daily=7,weekly=4,monthly=6`. `none` la retire. Voir [Déclarer une politique](/fr/docs/backup-restore-retention#declare-a-policy) pour les applications qu'elle atteint |
| `--rpo`, `--repo-rpo`, `--repo-cell-size` | Voir [Sauvegardes de niveau critique](/fr/docs/backup-restore-critical) |
| `--enable`, `--disable` | Activer ou désactiver la stratégie |

Les noms inconnus sont refusés à l'enregistrement de la stratégie.

Listez et inspectez avec `rdc backup strategy list` et `rdc backup strategy show <name>`. Supprimez avec `rdc backup strategy remove <name>`, ajoutez `--unbind` pour la retirer de toutes les machines, ou `--destination <name>` pour ne supprimer qu'une destination.

## Originaux et forks

Une stratégie sauvegarde les originaux. Un fork est une copie de travail, sa sauvegarde est donc facultative. Sans `--include`, une stratégie couvre tout ce qui se trouve sur le datastore, sauf les forks enregistrés dans la configuration. Un dépôt que la configuration ne connaît pas reste couvert.

| À sauvegarder | Utilisez |
|------------|-----|
| Un original | `--include orders` |
| Un fork | `--include orders:test` |
| Un original et ses forks | `--include 'orders:*'` |
| Tous les forks | `--include-forks` |

`--include` limite une stratégie aux noms qu'elle liste. Pour ajouter un fork à une stratégie qui couvre tout, donnez au fork un objectif avec `--repo-rpo orders:test=24h`, ou utilisez une deuxième stratégie. `--exclude orders` écarte l'original, et `--exclude 'orders:*'` écarte aussi ses forks.

Créer, supprimer ou promouvoir un fork avec rdc sur un ordinateur met à jour la planification déployée. Elle reste telle quelle quand la commande est passée par le service hébergé, quand une sauvegarde est en cours ou quand les minuteurs ne nomment aucun serveur de compte. rdc le signale alors, et `rdc backup schedule -m server-1` la met à jour. Après une promotion, l'original garde ses sauvegardes, désormais avec les données promues.

Quand l'original est supprimé ou qu'un fork est renommé dans la configuration, le fork peut devenir un original que les minuteurs écartent encore. `rdc backup status` nomme une telle application et se termine avec 1.

Une planification déployée avec rdc 4.0.1 sauvegarde aussi les forks. Lancez `rdc backup schedule -m server-1` une fois après la mise à jour, depuis la configuration qui l'a déployée. L'exécution affiche d'abord les originaux qui restent et les forks qui sont écartés, et `--dry-run` affiche la même chose sans rien modifier. Les forks sauvegardés jusque-là sont nommés dans un avertissement, avec leurs identifiants, car une autre configuration peut avoir l'un d'eux comme original. Les instantanés déjà stockés ne sont pas supprimés.

Mettez rdc à jour sur chaque ordinateur qui partage la configuration avant d'utiliser `--include-forks` : rdc 4.0.1 perd ce réglage lorsqu'il enregistre la configuration.

## Lier et déployer

Une stratégie liée à aucune machine n'est jamais déployée. La liaison ne modifie que la configuration locale : la machine n'est donc pas touchée avant un déploiement.

1. Liez : `rdc backup strategy bind hourly-hot --machine server-1`. Annulez avec `unbind`.
2. Prévisualisez : `rdc backup schedule -m server-1 --dry-run`. La commande liste chaque stratégie comme `created`, `updated`, `unchanged` ou `removed`.
3. Déployez : `rdc backup schedule -m server-1`. Relancez après chaque modification de stratégie ou de liaison. Après la désactivation ou la dissociation de la dernière stratégie, cette commande retire les minuteurs de la machine. D'ici là, ils continuent de s'exécuter. La commande demande d'abord confirmation, car cela arrête toutes les sauvegardes planifiées sur cette machine, et les minuteurs d'une autre configuration peuvent avoir la même apparence. Un script le confirme avec `--adopt-origin`.

Le déploiement ne touche que les planifications dont le contenu a changé : une répétition ne fait donc rien. Si une sauvegarde est en cours pour une stratégie sur le point de changer, le déploiement s'arrête avec une indication pour l'annuler ou passer `--force`, qui applique la modification au prochain déclenchement sans tuer l'exécution. `--reset-failed` efface la trace des exécutions échouées antérieures sur la machine après un déploiement réussi, et est désactivé par défaut afin que les échecs antérieurs restent visibles pour les alertes.

Le déploiement compare les nouveaux minuteurs avec ceux de la machine. Il nomme chaque original qui serait sauvegardé moins souvent, avec l'intervalle le plus long ou le nombre de sauvegardes par semaine, avant et après. Plusieurs sauvegardes dans la même heure comptent pour une seule. Une personne est avertie et le déploiement continue, et un agent IA est refusé. Une heure définie sur la machine elle-même, avec `systemctl edit`, reste en vigueur et n'est pas comparée.


## Lancer, inspecter et annuler

```bash
rdc backup run weekly-cold -m server-1
rdc backup status -m server-1
rdc backup cancel weekly-cold -m server-1
```

`run` lance une sauvegarde immédiatement, même si aucun minuteur n'est déployé. `status` affiche les minuteurs, les résultats récents et une ligne par destination, et nomme chaque dépôt dont la sauvegarde propre s'est arrêtée. Un fork qu'aucune planification ne couvre est listé comme facultatif et ne constitue pas un constat. Omettez le nom de la stratégie pour les traiter toutes.

## Garder les gros dépôts hors des stratégies fréquentes

Un dépôt volumineux et entièrement régénérable, ou dont la sauvegarde dépasserait l'intervalle, a sa place dans une stratégie hebdomadaire via `--include`, car un dépassement abandonne tous les déclenchements du minuteur pendant sa durée ([Instantanés à froid](/fr/docs/backup-restore-cold)). Sauvegarder uniquement les sources brutes suffit souvent.

## Espace du pool et interruptions

Chaque exécution part d'un instantané momentané du datastore, de sorte que les données sont cohérentes pendant que les dépôts continuent d'écrire. Jusqu'à la fin de l'exécution, cet instantané épingle des blocs partagés : les suppressions et les [trims](/fr/docs/repositories-storage#reclaim-space-with-trim) libèrent donc moins d'espace. Le [rapport de santé du stockage](/fr/docs/monitoring#storage-health) indique la quantité épinglée. Un arrêt ou un redémarrage interrompt le transfert, et l'exécution suivante reprend à partir des cellules déjà stockées.

## Voir aussi

- [Sauvegarde et restauration](/fr/docs/backup-restore)
- [Destinations de sauvegarde](/fr/docs/backup-destinations)
- [Rétention et stockage](/fr/docs/backup-restore-retention)
