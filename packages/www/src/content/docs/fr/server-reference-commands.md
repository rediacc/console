---
title: "Référence du serveur : commandes"
description: "Les commandes renet pour les dépôts, compose, les daemons, le proxy, l'état, les points de contrôle et la maintenance sur un serveur."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3.1
language: fr
sourceHash: "c5377af213da0ba6"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Référence du serveur : commandes

`renet` est le binaire côté serveur et exige root (`sudo`). La plupart des tâches ont un équivalent `rdc` qui gère les identifiants et la résolution des machines, et qui est préférable depuis un poste de travail. Lancez `renet <command> --help` pour voir toutes les options. Pour l'organisation et les workflows, voir [Référence du serveur](/fr/docs/server-reference).

## Dépôts

| Tâche | Commande |
|---|---|
| Lister | `renet repository list` |
| Détails | `renet repository status --name {uuid}` |
| Créer | `renet repository create --name {uuid} --network-id {id} --size 2G` |
| Démarrer (monter, puis `up()`) | `renet repository up --name {uuid} --network-id {id} --password-stdin` |
| Arrêter (`down()`) | `renet repository down --name {uuid} --network-id {id}` |
| Fork (instantané, copie sur écriture) | `renet repository fork --name {uuid} --tag {tag}` |
| Agrandir pendant l'exécution | `renet repository expand --name {uuid} --size 4G` |
| Supprimer avec toutes les données | `renet repository delete --name {uuid} --network-id {id}` |

## Compose et Docker

```bash
sudo renet compose -- up -d
sudo renet compose -- logs -f
sudo renet docker --network-id {id} -- ps
sudo renet docker --network-id {id} -- logs -f {container}
```

Lancez compose depuis le répertoire qui contient `docker-compose.yml`.

## État

```bash
renet ps                      # overall status
renet list all                # system, containers and repositories
renet list containers         # containers across all daemons
renet list repositories       # status and disk usage
renet ips --network-id {id}   # IP allocations of one network
```

## Daemons

Chaque dépôt a son propre daemon Docker :

```bash
renet daemon status --network-id {id}
renet daemon start  --network-id {id}
renet daemon stop   --network-id {id}
renet daemon logs   --network-id {id}
```

## Proxy

```bash
renet proxy status      # proxy and router health
renet proxy routes      # configured routes
renet proxy refresh     # re-read routes from running containers
renet proxy up          # start (and `down` to stop)
renet proxy logs
```

Les routes proviennent des labels des conteneurs. Voir [Réseau](/fr/docs/networking).

## Points de contrôle

Les points de contrôle enregistrent l'état des conteneurs en marche (CRIU) :

```bash
renet checkpoint create   --network-id {id}
renet checkpoint restore  --network-id {id}
renet checkpoint validate --network-id {id}
```

## Sauvegardes

Utilisez `rdc backup snapshot` et `rdc repo push` ou `rdc repo pull` plutôt que les commandes `renet backup`, car elles gèrent les identifiants et la résolution des machines. Voir [Sauvegarde et restauration](/fr/docs/backup-restore).

## Maintenance

```bash
renet prune --dry-run       # preview orphaned networks and IPs
renet prune                 # remove them
renet datastore status      # datastore health
renet datastore validate    # filesystem integrity check
renet datastore expand      # grow the datastore online
```

## Bac à sable du système de fichiers

Les sessions SSH dans un dépôt s'exécutent dans un bac à sable de système de fichiers Landlock. `renet sandbox-exec --detect` indique si le noyau le prend en charge.

## Hub

`renet hub` installe et gère les environnements par utilisateur. Voir [Hub](/fr/docs/hub).

## Voir aussi

- [Référence du serveur](/fr/docs/server-reference)
- [Référence du serveur : stockage](/fr/docs/server-reference-storage)
- [rdc et renet](/fr/docs/rdc-vs-renet)
