---
title: "Exploitation du Hub"
description: "Surveillez les environnements du Hub avec le tableau de bord et le journal d'audit, et nettoyez les données abandonnées des utilisateurs."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.3
language: fr
sourceHash: "f3e9734bfa9047cf"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Exploitation du Hub

Cette page couvre les tâches courantes d'un Hub en service : le tableau de bord, le journal d'audit et le nettoyage des données d'utilisateurs abandonnées. Pour l'installation, voir [Hub](/fr/docs/hub).

## Tableau de bord

Chaque utilisateur a un tableau de bord à `/_hub/dashboard` sur le domaine du Hub. Il affiche les environnements en cours avec leur état et leur modèle, des liens en un clic vers chaque route, les minuteurs d'inactivité, ainsi que l'utilisation du disque, le nombre de conteneurs et d'images par utilisateur. Les statistiques s'actualisent environ toutes les 30 secondes.

## Journal d'audit

Chaque événement de conteneur ou d'image déclenché par un utilisateur sur un daemon par utilisateur (create, start, stop, destroy, kill, pull, push) est ajouté sous forme d'une ligne JSON à `/var/log/rediacc/hub/<user>.log` :

```json
{"ts":"2026-04-16T05:53:12Z","user":"alice","type":"container","action":"start","resource":"abc123...","attrs":{"image":"hello-world:latest"}}
```

Le journal continue à travers le point de contrôle et la restauration. Limitez sa taille avec `logrotate` :

```
/var/log/rediacc/hub/*.log {
  daily
  rotate 30
  compress
  missingok
  notifempty
  copytruncate
}
```

## Nettoyer les données abandonnées

Les racines de données par utilisateur s'accumulent sur les hôtes qui tournent longtemps. Prévisualisez, puis supprimez, celles dont le daemon a disparu et qui sont plus anciennes que le seuil (30 jours par défaut) :

```bash
sudo renet hub gc <workspace-dir> --dry-run
sudo renet hub gc <workspace-dir> --max-age=30d
```

Pour l'exécuter chaque jour, planifiez la seconde commande avec le planificateur de l'hôte, par exemple cron.

## Arrêter l'environnement d'un utilisateur

```bash
renet hub status           # all containers, as JSON
renet hub stop alice       # stop one user's container
```

## Voir aussi

- [Hub](/fr/docs/hub)
- [Configuration du Hub](/fr/docs/hub-configuration)
- [OAuth du Hub](/fr/docs/hub-oauth)
- [Sauvegarde et restauration](/fr/docs/backup-restore)
