---
title: "Référence du serveur"
description: "Organisation des répertoires, services systemd et workflows courants pour travailler directement sur un serveur Rediacc."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3
language: fr
sourceHash: "2c30e5a8e1477481"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Référence du serveur

Cette page décrit l'aspect d'un serveur Rediacc par SSH : où se trouvent les fichiers, quels services tournent et comment faire les tâches courantes. La plupart du travail se fait depuis un poste de travail avec `rdc`. L'accès direct au serveur sert au débogage. Pour l'architecture, voir [Architecture](/fr/docs/architecture), et pour la différence entre les deux outils, [rdc et renet](/fr/docs/rdc-vs-renet).

## Organisation des répertoires

```
/mnt/rediacc/                          main datastore
├── repositories/{uuid}                encrypted disk images (LUKS)
├── mounts/{uuid}/                     decrypted repository
│   ├── .rediacc.json                  service to IP slot mapping
│   ├── .rediacc/docker/               Docker daemon data
│   └── {service}/                     docker-compose.yml, Rediaccfile, data/
└── immovable/                         read-only shared content

/opt/rediacc/proxy/                    reverse proxy configuration and certificates
/run/rediacc/net-{id}/docker-{id}.sock per-repository Docker socket
```

`{id}` est l'ID réseau du dépôt, affiché par `renet list repositories`.

## Services systemd

Chaque dépôt a ces unités :

| Unité | Rôle |
|---|---|
| `rediacc-docker-{id}.service` et `.socket` | Daemon Docker isolé et son socket |
| `rediacc-loopback-{id}.service` | Alias d'IP de loopback |
| `rediacc-k3s-{id}.service` | Nœud de cluster (hôtes de cluster uniquement) |

Partagées par tous les dépôts :

| Unité | Rôle |
|---|---|
| `rediacc-router.service` | Découverte des routes |
| `rediacc-autostart.service` | Monte les dépôts au démarrage |
| `rediacc-autostart-reconcile.timer` | Toutes les quelques minutes, redémarre les dépôts en démarrage automatique qui sont tombés |

## Tâches courantes

Toutes les commandes `renet` exigent root. `renet compose` et `renet docker` exigent `--` avant les arguments transmis.

### Exécuter une commande dans un conteneur

```bash
sudo renet docker --network-id {id} -- exec -it {container} bash
```

### Recréer les services après un changement de configuration

Lancez depuis le répertoire qui contient `docker-compose.yml` :

```bash
sudo renet compose -- up -d
```

Les conteneurs modifiés sont recréés.

### Trouver quel daemon exécute un conteneur

```bash
renet list containers
```

Le même socket Docker est joignable directement avec `DOCKER_HOST=unix:///run/rediacc/net-{id}/docker-{id}.sock docker ps`.

### Créer et démarrer un dépôt

1. Créez-le. Les dépôts sont chiffrés par défaut :

   ```bash
   sudo renet repository create --name {uuid} --network-id {id} --size 2G
   ```

2. Ajoutez `docker-compose.yml`, `Rediaccfile` et `.rediacc.json` au montage.
3. Démarrez-le :

   ```bash
   sudo renet repository up --name {uuid} --network-id {id} --password-stdin
   ```

## Conseils

- Lancez compose depuis le répertoire qui contient `docker-compose.yml`.
- Ne modifiez jamais les attributions d'emplacements de `.rediacc.json` après le déploiement.
- Utilisez les chemins de socket `/run/rediacc/...`, pas les anciens `/var/run/`.
- Lancez `renet prune --dry-run` de temps en temps pour trouver les réseaux et IP orphelins.
- Prenez un instantané de sauvegarde avant des changements risqués (`rdc backup snapshot`).
- Perdre le mot de passe d'un dépôt signifie perdre ses données.

## Voir aussi

- [Référence du serveur : commandes](/fr/docs/server-reference-commands)
- [Référence du serveur : stockage](/fr/docs/server-reference-storage)
- [Réseau](/fr/docs/networking)
- [Hub](/fr/docs/hub)
