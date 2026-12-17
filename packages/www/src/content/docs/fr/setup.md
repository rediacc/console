---
title: "Configuration d'une machine"
description: "Créez une configuration, enregistrez un serveur et provisionnez-le pour des dépôts chiffrés."
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3
language: fr
sourceHash: "cf6f7b06bc6e5393"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Configuration d'une machine

Une machine est un serveur qui héberge des dépôts. La mettre en place prend trois commandes : créer une configuration, enregistrer le serveur et le provisionner. Le trafic public, les backends de stockage et le provisionnement cloud sont facultatifs et décrits sur leurs propres pages.

## Créer une configuration

Une configuration est un fichier nommé qui contient les paramètres SSH, les machines et les correspondances de dépôts. Elle est stockée dans `~/.config/rediacc/<name>.json` ; la configuration par défaut est `rediacc.json` et est créée automatiquement à la première utilisation.

```bash
rdc config init my-infra --ssh-key ~/.ssh/id_ed25519
```

`--renet-path <path>` remplace l'emplacement de l'agent Rediacc sur les machines distantes. Pour changer la clé plus tard, exécutez `rdc config ssh set --key <path>`.

## Ajouter une machine

```bash
rdc machine add server-1 --ip 203.0.113.50 --user deploy
```

| Option | Description |
|--------|-------------|
| `--ip <address>` | Adresse IP ou nom d'hôte du serveur |
| `--user <username>` | Utilisateur SSH, qui a besoin des droits `sudo` |
| `--port <port>` | Port SSH, `22` par défaut |

La commande récupère les clés d'hôte SSH du serveur. Après la réinstallation d'un serveur, actualisez-les avec `rdc machine scan-keys server-1`. Listez les machines enregistrées avec `rdc machine list`.

## Provisionner la machine

```bash
rdc machine setup server-1
```

La commande installe l'agent Rediacc correspondant, Docker, containerd et les outils de chiffrement de disque, crée l'utilisateur système `rediacc` et prépare le datastore qui contient les dépôts chiffrés. Elle peut être relancée sans risque.

| Option | Description |
|--------|-------------|
| `--datastore-path <path>` | Répertoire du datastore sur le serveur, `/mnt/rediacc` par défaut |
| `--datastore-size <size>` | Part du disque à allouer, `95%` par défaut ; accepte `50G` ou `1T` |
| `--offline` | Configuration isolée du réseau : aucun appel au gestionnaire de paquets, Docker et ses outils doivent donc déjà être installés |
| `--no-converge` | Ne pas redémarrer les daemons de dépôts qui utilisent une ancienne organisation d'exécution |
| `--debug` | Sortie détaillée |

Les backends de datastore et le redimensionnement sont décrits dans [Datastores](/fr/docs/setup-datastore).

## Vérifier la connexion

```bash
rdc term connect server-1 -c "hostname"
rdc doctor
```

La première commande exécute une commande par SSH. `rdc doctor` vérifie la chaîne d'outils locale, la clé SSH et la configuration. Les échecs sont expliqués dans [Dépannage](/fr/docs/troubleshooting).

## Configuration de l'infrastructure

Une machine qui sert du trafic public a besoin d'un domaine de base, d'adresses publiques et d'un contact TLS. Ils se définissent avec `rdc machine infra set` et se poussent avec `rdc machine infra push`. Les options et le comportement du DNS sont décrits dans [Configuration du trafic public](/fr/docs/setup-infrastructure).

## Plusieurs configurations

Gardez une configuration par environnement et sélectionnez-la sur n'importe quelle commande avec `--config` :

```bash
rdc config init production --ssh-key ~/.ssh/id_prod
rdc config init staging --ssh-key ~/.ssh/id_staging
rdc repo list -m server-1 --config production
rdc config list
rdc config show
```

`rdc config current` affiche la configuration active. La variable d'environnement `REDIACC_CONFIG` en sélectionne une pour tout un shell.

## Voir aussi

- [Datastores](/fr/docs/setup-datastore) pour le stockage local et Ceph
- [Configuration du trafic public](/fr/docs/setup-infrastructure) pour les domaines, TLS et le DNS
- [Provisionnement cloud](/fr/docs/setup-cloud-provisioning) pour créer des serveurs depuis un fournisseur
- [Prérequis](/fr/docs/requirements) pour les systèmes d'exploitation de serveur pris en charge
- [Dépôts](/fr/docs/repositories) pour l'étape suivante
