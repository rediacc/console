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
sourceHash: "8207245f4d8e46db"
sourceCommit: "cb59141ddcf8bcec46738b87c27e23d7fe82c037"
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

Le journal continue lorsqu'un conteneur est supprimé et qu'un nouveau est créé. Limitez sa taille avec `logrotate` :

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

Les racines de données par utilisateur s'accumulent sur les hôtes qui tournent longtemps. Prévisualisez, puis supprimez, celles dont le daemon a disparu et qui sont plus anciennes que le seuil (30 jours par défaut). Les images qu'elles contiennent sont supprimées aussi :

```bash
sudo renet hub gc <workspace-dir> --dry-run
sudo renet hub gc <workspace-dir> --max-age=30d
```

Pour l'exécuter chaque jour, planifiez la seconde commande avec le planificateur de l'hôte, par exemple cron. `--max-age` accepte des heures, des jours ou des semaines, comme `12h`, `30d` ou `2w`, mais pas `0`.

## Arrêter l'environnement d'un utilisateur

Le [tableau de bord](#dashboard) a un bouton **Stop** sur chaque environnement. Les utilisateurs arrêtent le leur. Un administrateur voit tous les environnements et peut arrêter chacun d'eux. L'arrêt met fin aux processus en cours. L'espace de travail et le dossier personnel sont conservés, sauf en [mode éphémère](/fr/docs/hub-configuration#ephemeral-mode).

Pour désigner des administrateurs, définissez `HUB_ADMIN_USERS` dans `hub/.env` avec leurs noms d'utilisateur, séparés par des virgules, et redémarrez le Hub sur la machine :

```bash
sudo systemctl restart rediacc-hub
```

Le redémarrage n'arrête pas les environnements, et les utilisateurs restent connectés.

Root peut aussi travailler sur la machine du Hub, sans connexion. Lorsque le Hub écoute sur un autre port que 7112, ajoutez `--port <port>` :

```bash
sudo renet hub status           # all containers, as JSON
sudo renet hub stop alice       # stop one user's container
sudo renet hub signout alice    # end one user's sign-in, --all for everyone
```

La suppression d'un utilisateur chez le fournisseur prend effet à la connexion suivante. `signout` met fin à l'accès immédiatement et ferme les terminaux ouverts, mais l'environnement continue de tourner jusqu'à `stop` ou jusqu'à l'expiration du délai d'inactivité. Déconnectez un utilisateur avant l'arrêt, car la requête suivante d'un utilisateur connecté redémarre l'environnement.

`HUB_ADMIN_USERS`, les trois commandes et `--max-age` en jours ou en semaines nécessitent un agent Rediacc plus récent que 4.0.1. `rdc machine setup <machine>` le met à jour.

## Voir aussi

- [Hub](/fr/docs/hub)
- [Configuration du Hub](/fr/docs/hub-configuration)
- [OAuth du Hub](/fr/docs/hub-oauth)
- [Sauvegarde et restauration](/fr/docs/backup-restore)
