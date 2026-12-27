---
title: Services
description: "Déployez et gérez des services conteneurisés avec un Rediaccfile : démarrage, arrêt, opérations en masse et règles de compose que chaque service suit."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5
language: fr
sourceHash: "01421373905c026d"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Services

Les services sont les conteneurs qu'un dépôt exécute. Un **Rediaccfile**, un script Bash à l'intérieur du dépôt, définit comment ils démarrent et s'arrêtent, et `renet compose`, la commande de l'agent Rediacc sur la machine, les exécute sur le daemon Docker propre au dépôt.

## Le Rediaccfile

Un Rediaccfile s'appelle `Rediaccfile` ou `rediaccfile` et se trouve à la racine du dépôt ou dans un sous-répertoire de premier niveau. Les répertoires cachés sont ignorés. Le fichier est chargé avec `source` : ses fonctions partagent donc un seul shell et voient l'environnement exporté.

| Fonction | S'exécute quand | En cas d'échec |
|---|---|---|
| `up()` | Le dépôt démarre | Un échec à la racine arrête tout. Un échec dans un sous-répertoire est consigné et le reste continue |
| `down()` | Le dépôt s'arrête | Au mieux : chaque Rediaccfile est tenté |
| `health()` | Un contrôle de santé s'exécute | Sortie `0` ok, `1` avertissement, `2` erreur, `75` encore en préchauffage |
| `repair()` | `rdc repo repair` | Corrige ce que son propre `health()` a rapporté |

Chaque fonction est facultative. Un fichier minimal :

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

Utilisez `renet compose --` plutôt que `docker compose` : il applique le réseau de l'hôte, attribue les IP et ajoute les labels dont le proxy a besoin, et un simple `docker compose` est rejeté. N'utilisez pas `sudo docker` : `sudo` supprime `DOCKER_HOST`, et Rediacc le bloque.

### Ordre et organisation

`up` exécute d'abord la racine, puis les sous-répertoires de A à Z. `down` exécute les sous-répertoires de Z à A, puis la racine. Des groupes de services indépendants obtiennent chacun un sous-répertoire avec son propre Rediaccfile et son propre fichier compose.

### Environnement

| Variable | Description |
|---|---|
| `REDIACC_WORKING_DIR` | Chemin de montage du dépôt |
| `REDIACC_REPOSITORY` | GUID du dépôt |
| `REDIACC_NETWORK_ID` | Identifiant de l'environnement isolé du dépôt |
| `DOCKER_HOST` | Le daemon Docker propre au dépôt |
| `{SERVICE}_IP` | Adresse de chaque service, comme `POSTGRES_IP` |

La santé, la réparation, les délais d'expiration et le comportement à l'arrêt sont décrits dans [Cycle de vie du Rediaccfile](/fr/docs/services-lifecycle).

## Démarrer et arrêter

```bash
rdc repo up my-app
rdc repo down my-app
```

`repo up` monte le dépôt si nécessaire, démarre son daemon Docker, génère la carte des services à partir des fichiers compose et exécute `up()` dans chaque Rediaccfile. La sortie liste ensuite les routes du proxy pour chaque service, et les domaines personnalisés apparaissent comme l'URL principale.

| Option | S'applique à | Description |
|---|---|---|
| `--no-start` | `up` | Monter et préparer sans exécuter `up()` |
| `--no-wait` | `up` | Rendre la main une fois les conteneurs démarrés. Les contrôles de santé se terminent en arrière-plan |
| `--unmount` | `down` | Arrêter aussi le daemon Docker et démonter le dépôt |
| `--skip-router-restart` | les deux | Ne pas actualiser les routes du proxy |

Après `up()`, chaque service HTTP est sondé jusqu'à ce qu'il accepte des connexions : la première requête ne rencontre donc pas de 502 du proxy. La sonde abandonne après 15 secondes, et `--no-wait` la saute.

## Opérations en masse

```bash
rdc repo up --all -m server-1
rdc repo down --all -m server-1
```

`down --all` arrête aussi les forks. `up --all` ne démarre les forks qu'avec `--include-forks`, et nomme chacun de ceux qu'il laisse de côté avec la commande qui le démarre.

| Option | Description |
|---|---|
| `--include-forks` | `up` uniquement : démarrer aussi les forks |
| `--dry-run` | Montrer ce qui se passerait |
| `--parallel` | `up` uniquement : exécuter les opérations en parallèle |
| `--concurrency <n>` | `up` uniquement : nombre maximal d'opérations simultanées (3 par défaut) |

## Secrets dans compose

Gardez les vrais identifiants hors des fichiers compose et des fichiers `.env` du dépôt, car les forks les héritent. Les [secrets de dépôt](/fr/docs/repositories-secrets) sont injectés au déploiement et ne sont pas copiés dans les forks.

## Voir aussi

- [Cycle de vie du Rediaccfile](/fr/docs/services-lifecycle) : santé, réparation, délais d'expiration
- [Privilèges et capacités](/fr/docs/services-privileges)
- [Réseau des services](/fr/docs/services-networking)
- [Démarrage automatique au boot](/fr/docs/services-autostart)
- [Réseau](/fr/docs/networking) et [La CLI et l'agent serveur](/fr/docs/cli-and-server-agent)
