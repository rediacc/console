---
title: "Configuration du Hub"
description: "Configurez les environnements du Hub avec des labels : routes, modèles de conteneur, Docker par utilisateur, limites, hooks, délai d'inactivité et mode éphémère."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: fr
sourceHash: "612072087601eda5"
sourceCommit: "9cebff837d5360aba50bc00c0bc44c2db97a84df"
---

# Configuration du Hub

Tout le comportement du Hub se définit avec des labels sur le service Hub. Les secrets vont dans `hub/.env`, jamais dans des labels. Pour l'installation, voir [Hub](/fr/docs/hub).

## Routes

`rediacc.hub.route.<prefix>=<port>` associe `<prefix>.<domain>` à un port du conteneur de l'utilisateur.

```yaml
labels:
  - "rediacc.hub.route.code=8080"      # code.example.com -> :8080
  - "rediacc.hub.route.term=7681"      # term.example.com -> :7681
```

Chaque préfixe a aussi besoin d'un routeur Traefik qui pointe vers le port du Hub.

## Modèle de conteneur

| Label | Signification | Par défaut |
|---|---|---|
| `rediacc.hub.image` | Image du conteneur | Option `--container-image` |
| `rediacc.hub.command` | Commande de démarrage, compatible `bash -c` | aucune |
| `rediacc.hub.user` | Utilisateur du conteneur, non root recommandé | `vscode` |
| `rediacc.hub.workspace` | Point de montage de l'espace de travail | `/workspace` |
| `rediacc.hub.shm_size` | Mémoire partagée en octets | 1 Go |
| `rediacc.hub.docker` | `per-user` donne à chaque utilisateur un daemon Docker dédié | aucune |

La commande peut utiliser `__SERVICE_IP__` (ou `${SERVICE_IP}`) pour l'adresse propre du conteneur. La forme `__` évite une expansion prématurée par compose.

## Docker par utilisateur

Avec `rediacc.hub.docker=per-user`, chaque utilisateur obtient un `dockerd` dédié, disponible sous `/var/run/docker.sock` dans son conteneur. Les utilisateurs exécutent `docker build` et `docker run` sans conteneurs privilégiés ni Docker-in-Docker, et ne voient ni les conteneurs ni les images des autres utilisateurs. La racine des données persiste entre les sessions : les images en cache sont donc toujours là après un délai d'inactivité.

## Limites

| Label | Exemple | S'applique à |
|---|---|---|
| `rediacc.hub.limits.cpu` | `200%` (2 cœurs) | Le conteneur et le daemon de l'utilisateur |
| `rediacc.hub.limits.memory` | `8G` | Le conteneur et le daemon de l'utilisateur |

## Plusieurs modèles

Les utilisateurs choisissent un modèle à la connexion avec `https://code.example.com/_hub/login?template=python`. Changer de modèle à une connexion ultérieure reconstruit le conteneur. Les modèles se définissent avec `rediacc.hub.templates.<name>.<field>`, où les champs sont `image`, `command` et `user`. `rediacc.hub.template` nomme le modèle par défaut.

```yaml
labels:
  - "rediacc.hub.template=lite"
  - "rediacc.hub.templates.lite.image=ghcr.io/org/devcontainer:lite"
  - "rediacc.hub.templates.lite.command=exec openvscode-server --host __SERVICE_IP__ --port 8080"
  - "rediacc.hub.templates.python.image=python:3.12-slim"
  - "rediacc.hub.templates.python.command=pip install jupyterlab && exec jupyter lab --ip=__SERVICE_IP__ --port=8888"
```

Les labels plats `rediacc.hub.image` et `rediacc.hub.command` définissent le modèle par défaut implicite.

## Hooks de cycle de vie

Les hooks s'exécutent dans le conteneur sous l'utilisateur du conteneur.

| Label | S'exécute |
|---|---|
| `rediacc.hub.hook.on_create` | Après la création d'un conteneur, également après un délai d'inactivité |
| `rediacc.hub.hook.checkpoint.pre_dump` | Non appelé dans cette version |
| `rediacc.hub.hook.checkpoint.post_restore` | Non appelé dans cette version |

## Délai d'inactivité

Lorsqu'un conteneur est inactif depuis plus longtemps que `--idle-timeout`, le Hub le supprime et arrête le daemon de l'utilisateur. L'espace de travail et le dossier personnel sont conservés, sauf en mode éphémère. La visite suivante crée un nouveau conteneur. Les fichiers de l'espace de travail et du dossier personnel sont là. Les programmes en cours, les sessions de terminal et tout ce qui a été installé ailleurs dans le conteneur ne sont plus là. `--idle-timeout=0` garde les conteneurs en marche indéfiniment.

`--checkpoint` et le label `rediacc.hub.checkpoint` n'ont aucun effet dans cette version.

## Mode éphémère

`rediacc.hub.mode=ephemeral` donne un environnement propre avec chaque nouveau conteneur, pour des démonstrations, de la formation ou de la CI. L'espace de travail est en RAM, il n'y a pas de dossier personnel durable, et tous les fichiers disparaissent avec le conteneur. Le mode par défaut, `persistent`, conserve l'espace de travail et le dossier personnel.

## Voir aussi

- [Hub](/fr/docs/hub)
- [OAuth du Hub](/fr/docs/hub-oauth)
- [Exploitation du Hub](/fr/docs/hub-operations)
