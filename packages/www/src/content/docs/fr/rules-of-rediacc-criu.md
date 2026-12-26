---
title: "Règles de la migration à chaud"
description: "La mémoire des conteneurs n'est pas enregistrée dans cette version : ce que fait --checkpoint, et ce que cela signifie pour une application."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: fr
sourceHash: "a4eab4a6bc4c925a"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Règles de la migration à chaud

> La mémoire des conteneurs en marche n'est ni enregistrée ni rechargée dans cette version. Chaque application démarre à partir de son disque.

| Commande | Effet |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Refusé dans cette version. L'application démarre à partir de son disque. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Refusé dans cette version. L'application démarre à partir de son disque. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Refusé dans cette version. L'application démarre à partir de son disque. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Refusé dans cette version. L'application démarre à partir de son disque. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | Refusé dans cette version. L'application démarre à partir de son disque. |
| `rdc repo up <repo> --skip-checkpoint` | Sans effet dans cette version : l'application démarre toujours à partir de son disque. |
| `renet hub start --checkpoint` et le label `rediacc.hub.checkpoint` | Sans effet dans cette version : un conteneur inactif est supprimé et son espace de travail reste. |
| Le label `rediacc.checkpoint=true` | Sans effet dans cette version : il n'enregistre rien et ne donne aucun droit supplémentaire au conteneur. Le démarrage de l'application le signale. |

## Ce que cela signifie pour une application

- **La mémoire disparaît à l'arrêt.** Ce qu'un conteneur ne garde qu'en mémoire est perdu après un arrêt, un déplacement ou un démarrage sur une autre machine, et un fork ne le reçoit pas. Conservez dans un volume tout ce qui doit survivre.
- **Les connexions se terminent aussi.** Chaque connexion durable (pools de bases de données, websockets, files) doit se rétablir d'elle-même. Utilisez des bibliothèques qui le font.
- **La copie d'une application en marche** contient ce qui se trouve sur le disque à ce moment-là, comme après une coupure de courant. Pour une copie qui contient tout, arrêtez d'abord l'application.
- **Droits.** Un service qui a besoin pour lui-même d'une capacité comme `NET_ADMIN` l'indique dans son fichier compose avec `cap_add`. [Labels de capacités](/fr/docs/services-privileges#capability-labels) précise lesquelles sont acceptées.
- **Les politiques de redémarrage** sont gérées automatiquement. Laissez-les tranquilles.
- **Adresses.** Connectez-vous aux autres services par nom de service, pas par les noms DNS de Docker.

## La mémoire enregistrée par une version antérieure

Une application peut encore détenir de la mémoire qu'une version antérieure a enregistrée. Le démarrage suivant ne l'utilise pas : il la met de côté dans le volume, et l'application démarre à partir de son disque. Le démarrage indique la commande qui la supprime.

## Voir aussi

- [Règles de Rediacc](/fr/docs/rules-of-rediacc)
- [Sauvegarde et restauration](/fr/docs/backup-restore)
- [Dépôts](/fr/docs/repositories)
- [Tutoriel de migration à chaud](/fr/docs/tutorial-live-migration)
