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
sourceHash: "9abc81b10c621981"
sourceCommit: "b6bcdfd60d408f1e1fdb52e1d606f054f5ae3bb3"
---

# Sauvegardes planifiées

Une stratégie est une planification nommée avec un mode de sauvegarde, une limite de bande passante facultative, des filtres de dépôts et une politique de rétention. Les stratégies sont liées à des machines, et un déploiement transforme celles qui sont liées en minuteurs planifiés sur la machine.

Une configuration courante est une stratégie à chaud horaire pour chaque dépôt, plus une stratégie à froid hebdomadaire pour les dépôts qui ont besoin d'[instantanés cohérents au niveau applicatif](/fr/docs/backup-restore-cold). Les cellules partagées ne sont stockées qu'une fois.

## Définir une stratégie

```bash
rdc backup strategy set hourly-hot --destination hosted --cron "0 * * * *" --mode hot --bwlimit 20M --enable
rdc backup strategy set weekly-cold --destination hosted --cron "15 3 * * 0" --mode cold --include shop,mail --enable
```

| Option | Effet |
|--------|--------|
| `--destination <name>` | Un libellé pour la destination. Ajoutez `--target <storeId>` pour choisir un magasin, voir [Destinations de sauvegarde](/fr/docs/backup-destinations) |
| `--cron <expression>` | Planification, comme `"0 2 * * *"` |
| `--mode <hot\|cold>` | Mode de sauvegarde |
| `--bwlimit`, `--read-bwlimit`, `--cpu-limit` | Plafonds d'envoi, de lecture disque et de CPU. `none` efface les deux derniers |
| `--include <repos>`, `--exclude <repos>` | Filtres séparés par des virgules. En définir un efface l'autre, et `none` efface un filtre |
| `--retention <spec>` | Par exemple `last=7,daily=7,weekly=4,monthly=6`. `none` la retire |
| `--rpo`, `--repo-rpo`, `--repo-cell-size` | Voir [Sauvegardes de niveau critique](/fr/docs/backup-restore-critical) |
| `--enable`, `--disable` | Activer ou désactiver la stratégie |

Sans `--include`, une stratégie couvre chaque dépôt du datastore. Un nom seul couvre le dépôt et ses forks, et `name:tag` un seul fork. Les noms inconnus sont refusés à l'enregistrement de la stratégie.

Listez et inspectez avec `rdc backup strategy list` et `rdc backup strategy show <name>`. Supprimez avec `rdc backup strategy remove <name>`, ajoutez `--unbind` pour la retirer de toutes les machines, ou `--destination <name>` pour ne supprimer qu'une destination.

## Lier et déployer

Une stratégie liée à aucune machine n'est jamais déployée. La liaison ne modifie que la configuration locale : la machine n'est donc pas touchée avant un déploiement.

1. Liez : `rdc backup strategy bind hourly-hot --machine server-1`. Annulez avec `unbind`.
2. Prévisualisez : `rdc backup schedule -m server-1 --dry-run`. La commande liste chaque stratégie comme `created`, `updated`, `unchanged` ou `removed`.
3. Déployez : `rdc backup schedule -m server-1`. Relancez après chaque modification de stratégie ou de liaison. Après la désactivation ou la dissociation de la dernière stratégie, cette commande retire les minuteurs de la machine. D'ici là, ils continuent de s'exécuter. La commande demande d'abord confirmation, car cela arrête toutes les sauvegardes planifiées sur cette machine, et les minuteurs d'une autre configuration peuvent avoir la même apparence. Un script le confirme avec `--adopt-origin`.

Le déploiement ne touche que les planifications dont le contenu a changé : une répétition ne fait donc rien. Si une sauvegarde est en cours pour une stratégie sur le point de changer, le déploiement s'arrête avec une indication pour l'annuler ou passer `--force`, qui applique la modification au prochain déclenchement sans tuer l'exécution. `--reset-failed` efface la trace des exécutions échouées antérieures sur la machine après un déploiement réussi, et est désactivé par défaut afin que les échecs antérieurs restent visibles pour les alertes.

## Lancer, inspecter et annuler

```bash
rdc backup run weekly-cold -m server-1
rdc backup status -m server-1
rdc backup cancel weekly-cold -m server-1
```

`run` lance une sauvegarde immédiatement, même si aucun minuteur n'est déployé. `status` affiche les minuteurs, les résultats récents et une ligne par destination, et nomme chaque dépôt dont la propre sauvegarde s'est arrêtée. Omettez le nom de la stratégie pour les traiter toutes.

## Garder les gros dépôts hors des stratégies fréquentes

Un dépôt volumineux et entièrement régénérable, ou dont la sauvegarde dépasserait l'intervalle, a sa place dans une stratégie hebdomadaire via `--include`, car un dépassement abandonne tous les déclenchements du minuteur pendant sa durée ([Instantanés à froid](/fr/docs/backup-restore-cold)). Sauvegarder uniquement les sources brutes suffit souvent.

## Espace du pool et interruptions

Chaque exécution part d'un instantané momentané du datastore, de sorte que les données sont cohérentes pendant que les dépôts continuent d'écrire. Jusqu'à la fin de l'exécution, cet instantané épingle des blocs partagés : les suppressions et les [trims](/fr/docs/repositories-storage#reclaim-space-with-trim) libèrent donc moins d'espace. Le [rapport de santé du stockage](/fr/docs/monitoring#storage-health) indique la quantité épinglée. Un arrêt ou un redémarrage interrompt le transfert, et l'exécution suivante reprend à partir des cellules déjà stockées.

## Voir aussi

- [Sauvegarde et restauration](/fr/docs/backup-restore)
- [Destinations de sauvegarde](/fr/docs/backup-destinations)
- [Rétention et stockage](/fr/docs/backup-restore-retention)
