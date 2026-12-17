---
title: "Guide de migration"
description: "Déplacez un projet existant, avec ses fichiers, ses services Docker et ses bases de données, vers un dépôt Rediacc chiffré."
category: "Guides"
tags:
  - migration
  - repositories
subcategory: data-protection
order: 11
language: fr
sourceHash: "5e57054e217a547b"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Guide de migration

Un projet existant, sur un serveur traditionnel ou une machine de développement, passe dans un dépôt chiffré en six étapes : créer le dépôt, envoyer les fichiers, corriger la propriété, ajouter un Rediaccfile, adapter le fichier compose et démarrer les services. Les prérequis sont la [CLI rdc](/fr/docs/installation) installée et une machine qui a suivi la [Configuration d'une machine](/fr/docs/setup).

## 1. Créer un dépôt

Dimensionnez-le pour le projet plus les images Docker et les données des conteneurs.

```bash
rdc repo create my-project -m server-1 --size 20G
```

Un dépôt arrêté peut être agrandi avec `rdc repo resize`, et un dépôt en marche avec `rdc repo expand`.

## 2. Envoyer les fichiers

Montez le dépôt sans démarrer les services, prévisualisez le transfert, puis envoyez.

```bash
rdc repo up my-project --no-start
rdc repo sync upload my-project --local ./my-project --dry-run
rdc repo sync upload my-project --local ./my-project
```

Les synchronisations ultérieures qui doivent correspondre exactement au répertoire local ajoutent `--mirror`, qui supprime les fichiers distants qui n'existent pas en local. Lancez-les d'abord avec `--dry-run`. D'autres options figurent dans [Outils](/fr/docs/tools).

## 3. Corriger la propriété des fichiers

Les fichiers envoyés portent la propriété de l'utilisateur local. Les fichiers des dépôts ont un propriétaire commun, de sorte que VS Code, les terminaux et les outils aient tous le même accès. Cette commande l'applique :

```bash
rdc repo admin ownership my-project
```

Lorsque des conteneurs Docker existent, la commande détecte leurs répertoires de données accessibles en écriture et les saute, car des services comme MariaDB ou Nextcloud possèdent leurs fichiers sous leurs propres utilisateurs.

- Exécutez-la après l'envoi.
- Exécutez-la de nouveau après le premier `repo up` lorsque des répertoires de données doivent être exclus. Avant que des conteneurs aient tourné, rien n'est exclu, et les conteneurs recréent leurs données au premier démarrage.
- `--uid <uid>` choisit un autre propriétaire pour des fichiers hérités. Gardez la valeur par défaut pour les nouveaux dépôts.

## 4. Ajouter un Rediaccfile

Le `Rediaccfile` à la racine du projet définit comment les services démarrent et s'arrêtent.

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

Utilisez `renet compose --`, jamais `docker compose` ni `sudo docker`. L'enveloppe ajoute le réseau de l'hôte, les adresses par service et la découverte de services dont les dépôts dépendent, et un `docker compose` nu est rejeté à la validation. `sudo` supprime aussi `DOCKER_HOST`, ce qui envoie les conteneurs vers le daemon du système. Le cycle de vie est détaillé dans [Services](/fr/docs/services).

## 5. Adapter le fichier compose

Supprimez les correspondances `ports:` et `network_mode`, et connectez les services par leur nom. Les détails et un exemple avant-après figurent dans [Migrer des fichiers Compose](/fr/docs/migration-compose).

## 6. Démarrer les services

```bash
rdc repo up my-project
rdc machine status server-1 --containers
```

`repo up` monte le dépôt, démarre son daemon Docker et exécute `up()` depuis les Rediaccfiles. Pour démarrer les services automatiquement après un redémarrage du serveur, exécutez `rdc repo admin autostart enable my-project`, qui stocke une clé sur le serveur : toute personne disposant de root peut ainsi monter le dépôt. Voir [Services](/fr/docs/services-autostart).

## Bases de données et dépendances

Pour les projets avec une base de données, comme WordPress avec MariaDB ou une API avec Redis, envoyez les fichiers, exécutez `repo up` pour que les conteneurs créent leurs répertoires de données, puis exécutez la correction de propriété. Ne téléversez pas `node_modules` et installez les dépendances dans `up()`.

## Dépannage

| Symptôme | Solution |
|---------|-----|
| Permission refusée après l'envoi | Exécutez `rdc repo admin ownership my-project` |
| Un conteneur a cessé de fonctionner après la correction de propriété | Arrêtez avec `rdc repo down`, supprimez le répertoire de données de ce conteneur et exécutez `rdc repo up` ; le conteneur le recrée |
| Un conteneur ne démarre pas | Lisez `rdc repo logs my-project -c <container>` et confirmez que le service a démarré par `renet compose` |

## Voir aussi

- [Migrer des fichiers Compose](/fr/docs/migration-compose)
- [Services](/fr/docs/services)
- [Règles de Rediacc](/fr/docs/rules-of-rediacc)
- [Sauvegarde et restauration](/fr/docs/backup-restore)
