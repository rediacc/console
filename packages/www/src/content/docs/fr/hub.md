---
title: "Hub"
description: "Donnez à chaque utilisateur un environnement de conteneur authentifié et isolé avec son propre daemon Docker, démarré à la demande et supprimé lorsqu'il est inactif, tandis que l'espace de travail reste."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14
language: fr
sourceHash: "8c1e52ffb2d03e7e"
sourceCommit: "cb59141ddcf8bcec46738b87c27e23d7fe82c037"
---

# Hub

Le Hub fournit des environnements conteneurisés par utilisateur derrière une connexion OAuth2. Les utilisateurs ouvrent une seule URL, s'authentifient auprès de n'importe quel fournisseur OAuth2 et arrivent dans un conteneur personnel. Les conteneurs démarrent à la demande, chaque utilisateur obtient un daemon Docker isolé, et un conteneur inactif est supprimé tandis que son espace de travail reste.

Le Hub se configure entièrement par des labels sur un service du `docker-compose.yml` d'un dépôt. Il s'exécute comme service sur l'hôte, installé sur la machine avec `sudo renet hub install`, une commande de l'agent Rediacc sur la machine.

## Comment cela fonctionne

1. Un utilisateur ouvre `code.example.com`, ou tout autre préfixe configuré.
2. Sans cookie de session, le Hub redirige vers le fournisseur OAuth2.
3. Après la connexion, le Hub cherche le conteneur de l'utilisateur. S'il n'en existe aucun, il crée un daemon Docker dédié et démarre le conteneur.
4. Les requêtes sont transmises par proxy à ce conteneur.
5. Après le délai d'inactivité, le conteneur est supprimé et le daemon de l'utilisateur s'arrête pour libérer de la mémoire. L'espace de travail et le dossier personnel sont conservés. La visite suivante crée un nouveau conteneur. Les fichiers de l'espace de travail et du dossier personnel sont là. Les programmes en cours, les sessions de terminal et tout ce qui a été installé ailleurs dans le conteneur ne sont plus là.

## Mettre en place un Hub

1. Ajoutez le service Hub au `docker-compose.yml` du dépôt. Le label `rediacc.install_as=systemd` l'exécute comme service de l'hôte, ce qu'exigent les daemons par utilisateur :

   ```yaml
   services:
     hub:
       env_file:
         - ./hub/.env
       command:
         - hub
         - start
         - --docker-socket=${DOCKER_SOCKET}
         - --network-id=${REDIACC_NETWORK_ID}
         - --base-domain=${HUB_DOMAIN}
         - --workspace-dir=${REDIACC_WORKING_DIR}/devbox/workspaces
         - --idle-timeout=30m
       labels:
         - "rediacc.install_as=systemd"
         - "rediacc.hub.route.code=8080"
         - "rediacc.hub.image=ghcr.io/your-org/devcontainer:latest"
         - "rediacc.hub.command=exec openvscode-server --host __SERVICE_IP__ --port 8080"
         - "rediacc.hub.docker=per-user"
         - "traefik.http.routers.hub-code.rule=Host(`code.${HUB_DOMAIN}`)"
         - "traefik.http.routers.hub-code.entrypoints=websecure"
         - "traefik.http.routers.hub-code.tls.certresolver=letsencrypt"
         - "traefik.http.services.hub-code.loadbalancer.server.port=7112"
   ```

   Chaque route a besoin de son propre routeur Traefik pointant vers le port du Hub, 7112.

2. Placez les paramètres OAuth2 et `HUB_DOMAIN` dans `hub/.env` (voir [OAuth du Hub](/fr/docs/hub-oauth)). Définissez-y aussi `HUB_ALLOWED_GROUPS` avec les groupes dont les membres peuvent se connecter, séparés par des virgules : sans cette variable, le Hub refuse toute connexion.
3. Démarrez le dépôt une fois avec `rdc repo up`. Installez ensuite le service de l'hôte sur la machine, en root. Exécutez la commande dans le dossier du fichier compose, car elle y lit les paramètres du dépôt :

   ```bash
   cd <folder of docker-compose.yml>
   sudo env DOCKER_SOCKET="$DOCKER_SOCKET" REDIACC_NETWORK_ID="$REDIACC_NETWORK_ID" REDIACC_WORKING_DIR="$REDIACC_WORKING_DIR" renet hub install docker-compose.yml
   ```

   `sudo env` reprend les paramètres que le shell possède déjà, car `sudo` seul les abandonne. Lorsqu'il manque un paramètre sans lequel le Hub ne peut pas démarrer, la commande le nomme et n'écrit rien. Sinon, elle démarre aussi le Hub.

## Commandes

| Commande | Rôle |
|---|---|
| `sudo renet hub install <compose-file>` | Créer le service de l'hôte pour les services `install_as=systemd` |
| `sudo renet hub uninstall <compose-file>` | Supprimer le service. Les racines de données des utilisateurs sont conservées. |
| `sudo renet hub gc <workspace-dir>` | Supprimer les racines de données abandonnées des utilisateurs (`--max-age`, `--dry-run`) |
| `sudo renet hub status` | État JSON de tous les conteneurs |
| `sudo renet hub stop <username>` | Arrêter le conteneur d'un utilisateur |
| `sudo renet hub signout <username>` | Mettre fin immédiatement à la connexion d'un utilisateur. `--all` à la place du nom d'utilisateur met fin à toutes les connexions. |

## Options de démarrage

| Option | Par défaut | Signification |
|---|---|---|
| `--idle-timeout` | `30m` | Supprimer les conteneurs inactifs depuis plus longtemps. Leur espace de travail et leur dossier personnel sont conservés. |
| `--max-containers` | `30` | Nombre maximal de conteneurs simultanés |
| `--checkpoint` | désactivé | Sans effet dans cette version : un conteneur inactif est supprimé et son espace de travail reste |
| `--container-image` | `ghcr.io/rediacc/devcontainer:latest` | Image utilisée lorsqu'aucun label n'en définit une |
| `--port` | `7112` | Port d'écoute du Hub |

## Voir aussi

- [Configuration du Hub](/fr/docs/hub-configuration) : modèles, limites, hooks et modes
- [OAuth du Hub](/fr/docs/hub-oauth) : configuration du fournisseur
- [Exploitation du Hub](/fr/docs/hub-operations) : tableau de bord, journal d'audit et nettoyage
- [Réseau](/fr/docs/networking)
- [Environnements de développement](/fr/docs/development-environments)
