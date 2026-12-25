---
title: "Supervision : santé du stockage et scrub"
description: "Lisez le rapport de santé du stockage pour le quota, l'espace partagé et récupérable, et vérifiez le scrub hebdomadaire d'intégrité du datastore."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.2
language: fr
sourceHash: "11b9b44331887555"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Supervision : santé du stockage et scrub

Un dépôt n'occupe de disque que pour les données qu'il contient, et les forks partagent les données inchangées avec leur parent. Le rapport de santé du stockage montre ce que coûte réellement chaque dépôt au pool, et le scrub hebdomadaire détecte la corruption silencieuse.

## Rapport de santé du stockage

```bash
rdc machine status server-1 --storage-health
```

| Colonne | Signification |
|---|---|
| Quota | Taille maximale que le dépôt peut atteindre |
| Allocated | Ce que le dépôt occupe actuellement dans le pool |
| Unique | Données qui n'appartiennent qu'à ce dépôt |
| Shared | Données partagées avec les forks et d'autres dépôts liés |
| Reclaimable | Espace alloué qui n'est plus utilisé ; [`rdc repo trim`](/fr/docs/repositories-storage#reclaim-space-with-trim) le rend. `-` lorsqu'il est démonté |
| Discards | Indique si l'espace libéré dans le dépôt retourne au pool |
| Divergence | Part du dépôt qui lui est propre |
| Frag | Score de fragmentation ; à titre informatif |

Le quota et l'allocation diffèrent volontairement. Un dépôt avec un quota de 20 Go qui stocke 6 Go coûte environ 6 Go au pool : le quota total peut donc dépasser la taille du pool.

Sous le tableau, un résumé du pool montre le niveau de remplissage et la quantité d'espace épinglée par les instantanés de sauvegarde. Pendant une sauvegarde, son instantané continue de référencer des données partagées : les suppressions et les trims libèrent donc moins d'espace jusqu'à la fin du cycle. Les instantanés périmés des sauvegardes interrompues sont supprimés automatiquement, ou avec `rdc machine prune`. Un second résumé donne la taille virtuelle, les données uniques, les données partagées et l'efficacité. Une efficacité proche de 100 % est normale pour de nombreux forks d'un même parent.

L'analyse prend de 5 à 15 secondes.

### À propos de la fragmentation

La colonne Frag paraît élevée sous des charges de bases de données et de conteneurs et ne prédit pas la vitesse de lecture sur SSD. Il n'y a volontairement aucune commande de défragmentation : défragmenter empêcherait les forks et les instantanés de partager des données et peut gonfler l'usage du pool.

## Scrub hebdomadaire

Chaque machine exécute chaque semaine un scrub d'intégrité de son datastore, le dimanche à 02:00 heure de la machine avec un délai aléatoire pouvant atteindre une heure, avec une priorité d'E/S au repos. Comptez environ 8 minutes par 100 Go sur SSD. La planification est mise en place automatiquement lors de l'installation ou de la mise à jour de l'agent Rediacc.

Le dernier résultat apparaît comme `scrub_status` dans `rdc machine status server-1 --system --output json`.

| Statut | Signification |
|---|---|
| `ok` | Le dernier scrub n'a trouvé aucune erreur |
| `never_run` | Le scrub est planifié mais ne s'est pas encore exécuté |
| `overdue` | Le dernier scrub date de plus de 14 jours |
| `errors_found` | Écarts de sommes de contrôle ; voir `total_errors` et `uncorrectable` |
| `failed` | Le scrub s'est terminé par une erreur |

Les blocs non corrigibles ne peuvent pas être réparés, car un datastore sur un seul disque ne détient pas de seconde copie. Restaurez le dépôt concerné depuis la dernière sauvegarde ([Sauvegarde et restauration](/fr/docs/backup-restore)).

### Lancer un scrub maintenant

Après une coupure de courant ou une migration de disque :

```bash
rdc term connect server-1 -c "sudo systemctl start rediacc-scrub.service"
```

La commande se termine quand le scrub est fini et n'affiche aucun résultat. Lisez le résultat dans `scrub_status`.

## Voir aussi

- [Supervision](/fr/docs/monitoring)
- [Dépôts](/fr/docs/repositories)
- [Limites](/fr/docs/limits)
