---
title: "Référence du serveur : commandes"
description: "Les commandes rdc pour les dépôts, compose, les daemons, le proxy, l'état, les points de contrôle et la maintenance sur un serveur, et les quelques commandes exécutées sur le serveur lui-même."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3.1
language: fr
sourceHash: "7cddf6671a5237c9"
sourceCommit: "e09780fa8ef5736dee6aef61de4e8dffdab3ef64"
---

# Référence du serveur : commandes

Chaque tâche serveur a une commande `rdc` qui s'exécute depuis le poste de travail, gère les identifiants et résout la machine. Quelques commandes s'exécutent sur le serveur lui-même, dans un Rediaccfile ou dans un shell root ouvert avec `rdc term connect`. Lancez n'importe quelle commande avec `--help` pour voir toutes les options. Pour les workflows, voir [Référence du serveur](/fr/docs/server-reference).

## Dépôts

| Tâche | Commande |
|---|---|
| Lister | `rdc repo list -m server-1` |
| Détails | `rdc repo status my-app` |
| Créer | `rdc repo create my-app -m server-1 --size 2G` |
| Démarrer (monter, puis `up()`) | `rdc repo up my-app` |
| Arrêter (`down()`) | `rdc repo down my-app` |
| Fork (prêt en quelques secondes, quelle que soit la taille) | `rdc repo fork my-app --tag {tag}` |
| Agrandir pendant l'exécution | `rdc repo expand my-app --size 4G` |
| Supprimer avec toutes les données | `rdc repo delete my-app` |

## Compose et Docker

Dans un Rediaccfile, `up()` et `down()` démarrent et arrêtent les services avec `renet compose`, une commande de l'agent Rediacc sur le serveur :

```bash
renet compose -- up -d
renet compose -- down
```

Depuis le poste de travail, lisez les journaux et exécutez des commandes dans un conteneur avec `rdc` :

```bash
rdc repo logs my-app -c {container}
rdc repo exec my-app -c {container} -- ps aux
```

Lancez compose depuis le répertoire qui contient `docker-compose.yml`.

## État

```bash
rdc machine status server-1        # system, repositories, containers and services
rdc repo list -m server-1          # repositories with status and disk usage
rdc repo status my-app             # one repository: mount, daemon, containers, disk
```

## Daemons

Chaque dépôt a son propre daemon Docker, démarré et arrêté avec le dépôt :

```bash
rdc repo status my-app             # is the daemon running
rdc repo health my-app             # run the repository's health checks
rdc repo repair my-app             # run its repair steps, then check again
```

## Proxy

```bash
rdc machine infra show server-1    # proxy, DNS and certificate configuration
rdc machine infra push server-1    # apply it to the machine
```

Sur le serveur, `sudo renet proxy status`, `sudo renet proxy routes` et `sudo renet proxy health` rendent compte du proxy, de ses routes et de leur santé. Les routes proviennent des labels des conteneurs. Voir [Réseau](/fr/docs/networking).

## Points de contrôle

Un point de contrôle enregistre l'état des conteneurs en marche, pour qu'un fork ou une restauration puisse les reprendre là où ils en étaient. Capturez-en un pendant le fork :

```bash
rdc repo fork my-app --tag {tag} --checkpoint
```

Le fork reprend les processus enregistrés à son premier `rdc repo up`. L'image mémoire n'est rechargée que si rien ne s'est exécuté sur le disque depuis sa capture. Sinon l'application démarre à partir de son disque, et rdc le signale. Voir [Règles de la migration à chaud](/fr/docs/rules-of-rediacc-criu).

## Sauvegardes

Utilisez `rdc backup snapshot` et `rdc repo push` ou `rdc repo pull`. Ces commandes gèrent les identifiants et la résolution des machines. Voir [Sauvegarde et restauration](/fr/docs/backup-restore).

## Maintenance

```bash
rdc machine prune server-1 --dry-run   # preview leftover resources
rdc machine prune server-1             # remove them
rdc datastore list server-1            # datastores on the machine
rdc datastore status <datastore>       # one datastore: usage, repositories, snapshots
rdc repo trim -m server-1              # return freed space to the datastore
rdc machine repair server-1            # run the safe fixes for health findings
```

## Bac à sable du système de fichiers

Les sessions shell ouvertes dans un dépôt, avec `rdc term connect my-app` ou `rdc vscode connect my-app`, sont confinées aux fichiers de ce dépôt. Le confinement est appliqué par le serveur, sans rien à configurer.

## Hub

`renet hub` installe et gère les environnements par utilisateur sur le serveur. Voir [Hub](/fr/docs/hub).

## Voir aussi

- [Référence du serveur](/fr/docs/server-reference)
- [Référence du serveur : stockage](/fr/docs/server-reference-storage)
- [La CLI et l'agent serveur](/fr/docs/cli-and-server-agent)
