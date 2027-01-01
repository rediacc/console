---
title: "Hub"
description: "Give each user an authenticated, isolated container environment with its own Docker daemon, started on demand and removed when idle, while the workspace stays."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14
language: en
---

# Hub

The Hub provides per-user containerized environments behind OAuth2 sign-in. Users open one URL, authenticate with any OAuth2 provider and land in a personal container. Containers start on demand, each user gets an isolated Docker daemon, and an idle container is removed while its workspace stays.

The Hub is configured entirely through labels on one service in a repository's `docker-compose.yml`. It runs as a service on the host, installed on the machine with `sudo renet hub install`, a command of the Rediacc agent on the machine.

## How it works

1. A user opens `code.example.com`, or any other configured prefix.
2. Without a session cookie, the Hub redirects to the OAuth2 provider.
3. After sign-in, the Hub finds the user's container. If none exists, it creates a dedicated Docker daemon and starts the container.
4. Requests are proxied to that container.
5. After the idle timeout, the container is removed and the user's daemon stops to free memory. The workspace and the home folder stay. The next visit creates a new container. Files in the workspace and in the home folder are there. Running programs, terminal sessions and anything installed elsewhere in the container are not.

## Set up a Hub

1. Add the Hub service to the repository's `docker-compose.yml`. The label `rediacc.install_as=systemd` runs it as a host service, which per-user daemons require:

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

   Each route needs its own Traefik router pointing at the Hub's port, 7112.

2. Put the OAuth2 settings and `HUB_DOMAIN` in `hub/.env` (see [Hub OAuth](/en/docs/hub-oauth)). Set `HUB_ALLOWED_GROUPS` there as well, to the groups whose members may sign in, separated by commas: without it the Hub refuses every sign-in.
3. Start the repository once with `rdc repo up`. Then install the host service on the machine, as root. Run the command in the folder of the compose file, because it reads the repository's settings from there:

   ```bash
   cd <folder of docker-compose.yml>
   sudo env DOCKER_SOCKET="$DOCKER_SOCKET" REDIACC_NETWORK_ID="$REDIACC_NETWORK_ID" REDIACC_WORKING_DIR="$REDIACC_WORKING_DIR" renet hub install docker-compose.yml
   ```

   `sudo env` takes along the settings that the shell already has, because `sudo` alone drops them. When a setting is missing without which the Hub cannot start, the command names it and writes nothing. Otherwise it also starts the Hub.

## Commands

| Command | Purpose |
|---|---|
| `sudo renet hub install <compose-file>` | Create the host service for the `install_as=systemd` services |
| `sudo renet hub uninstall <compose-file>` | Remove the service. User data-roots are kept. |
| `sudo renet hub gc <workspace-dir>` | Remove abandoned per-user data-roots (`--max-age`, `--dry-run`) |
| `sudo renet hub status` | JSON status of all containers |
| `sudo renet hub stop <username>` | Stop one user's container |
| `sudo renet hub signout <username>` | End one user's sign-in now. `--all` instead of the username ends every sign-in. |

## Start flags

| Flag | Default | Meaning |
|---|---|---|
| `--idle-timeout` | `30m` | Remove containers idle longer than this. Their workspace and home folder stay. |
| `--max-containers` | `30` | Maximum concurrent containers |
| `--checkpoint` | off | No effect in this version: an idle container is removed, and its workspace stays |
| `--container-image` | `ghcr.io/rediacc/devcontainer:latest` | Image used when no label sets one |
| `--port` | `7112` | Hub listen port |

## Related

- [Hub configuration](/en/docs/hub-configuration): templates, limits, hooks and modes
- [Hub OAuth](/en/docs/hub-oauth): provider setup
- [Hub operations](/en/docs/hub-operations): dashboard, audit log and cleanup
- [Networking](/en/docs/networking)
- [Development Environments](/en/docs/development-environments)
