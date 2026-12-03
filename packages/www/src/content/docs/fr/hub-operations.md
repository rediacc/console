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
sourceHash: "bd6cf5ea3812b5fc"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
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

Pour l'exécuter chaque jour, planifiez la commande avec un minuteur systemd (`OnCalendar=daily`, `Persistent=true`) dont le service exécute la seconde commande.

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
