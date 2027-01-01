---
title: "Référence du serveur"
description: "Où se trouvent les fichiers des dépôts, quels services d'arrière-plan maintiennent les dépôts en marche, et les tâches courantes sur un serveur Rediacc."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3
language: fr
sourceHash: "8a22892414c7dfef"
sourceCommit: "c2b666acb2624f552dd9dc3e32771ae87f056860"
---

# Référence du serveur

Cette page décrit ce qu'offre un serveur Rediacc lorsqu'une tâche demande plus que les commandes `rdc` du quotidien : où se trouvent les fichiers des dépôts, ce qui maintient les dépôts en marche et comment faire les tâches courantes. La plupart du travail se fait depuis un poste de travail avec `rdc`. Pour la conception d'ensemble, voir [Architecture](/fr/docs/architecture), et pour les deux parties de Rediacc, [La CLI et l'agent serveur](/fr/docs/cli-and-server-agent).

## Organisation des répertoires

Le datastore contient tous les dépôts de la machine, par défaut dans `/mnt/rediacc`. Les fichiers d'un dépôt ne sont lisibles que lorsqu'il est monté, et un shell ouvert avec `rdc term connect my-app` démarre à l'intérieur. Chaque service a son propre répertoire :

```
{service}/
├── docker-compose.yml
├── Rediaccfile
└── data/
```

Les images Docker, les volumes et les données des conteneurs sont eux aussi stockés dans le dépôt : ils sont donc chiffrés avec lui et le suivent dans les sauvegardes et les forks.

## Services systemd

L'agent Rediacc s'exécute sous forme de services d'arrière-plan sur la machine et ne demande aucune attention en fonctionnement normal. Ces services :

- Exécutent un daemon Docker isolé par dépôt monté.
- Maintiennent les routes du proxy inverse synchronisées avec les conteneurs en marche.
- Montent les dépôts en démarrage automatique au boot et, toutes les quelques minutes, redémarrent tout dépôt en démarrage automatique qui est tombé.

`rdc machine status server-1` les affiche, et `rdc machine health server-1` signale un service qui ne tourne pas. Après une mise à niveau, `rdc machine restart-services server-1` les fait passer sur la nouvelle version. Voir [Démarrage automatique](/fr/docs/services-autostart).

## Tâches courantes

### Exécuter une commande dans un conteneur

```bash
rdc repo exec my-app -c {container} -i -- bash
```

### Recréer les services après un changement de configuration

Relancez `rdc repo up` depuis le poste de travail :

```bash
rdc repo up my-app
```

Les conteneurs modifiés sont recréés. Dans un shell de dépôt, `renet compose -- up -d`, lancé depuis le répertoire qui contient `docker-compose.yml`, fait de même pour un service.

### Trouver quel daemon exécute un conteneur

```bash
rdc machine status server-1
```

Le rapport liste chaque dépôt avec ses conteneurs. `rdc repo status my-app` le restreint à un seul dépôt.

### Créer et démarrer un dépôt

1. Créez-le. Les dépôts sont chiffrés par défaut :

   ```bash
   rdc repo create my-app -m server-1 --size 2G
   ```

2. Ajoutez `docker-compose.yml` et un `Rediaccfile` au dépôt.
3. Démarrez-le :

   ```bash
   rdc repo up my-app
   ```

## Conseils

- Lancez compose depuis le répertoire qui contient `docker-compose.yml`.
- Ne modifiez jamais l'emplacement d'adresse d'un service dans `.rediacc.json` après le déploiement.
- Lancez `rdc machine prune server-1 --dry-run` de temps en temps pour trouver les ressources orphelines.
- Prenez un instantané de sauvegarde avant des changements risqués (`rdc backup snapshot`).
- Perdre le mot de passe d'un dépôt signifie perdre ses données.

## Voir aussi

- [Référence du serveur : commandes](/fr/docs/server-reference-commands)
- [Référence du serveur : stockage](/fr/docs/server-reference-storage)
- [Réseau](/fr/docs/networking)
- [Hub](/fr/docs/hub)
