---
title: "Hub"
description: "Offri a ogni utente un ambiente container autenticato e isolato con il proprio daemon Docker, avviato su richiesta e sottoposto a checkpoint quando è inattivo."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14
language: it
sourceHash: "e6b810a3d351c5ba"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Hub

L'Hub offre ambienti containerizzati per utente dietro un accesso OAuth2. Gli utenti aprono un unico URL, si autenticano con un qualsiasi provider OAuth2 e arrivano in un container personale. Ogni container si avvia su richiesta, ogni utente ottiene un daemon Docker isolato, e le sessioni inattive vengono sottoposte a checkpoint con CRIU in modo da riprendere in pochi secondi.

L'Hub si configura interamente con le etichette su un servizio del `docker-compose.yml` di un repository. Gira come servizio sull'host, installato sulla macchina con `sudo renet hub install`.

## Come funziona

1. Un utente apre `code.example.com`, o un altro prefisso configurato.
2. Senza un cookie di sessione, l'Hub reindirizza al provider OAuth2.
3. Dopo l'accesso, l'Hub cerca il container dell'utente. Se non esiste, crea un daemon Docker dedicato e avvia il container.
4. Le richieste vengono inoltrate in proxy a quel container.
5. Dopo il timeout di inattività, il container viene sottoposto a checkpoint e il daemon dell'utente si ferma per liberare memoria. Il successivo accesso ripristina entrambi.

## Configurare un Hub

1. Aggiungi il servizio Hub al `docker-compose.yml` del repository. L'etichetta `rediacc.install_as=systemd` lo esegue come servizio dell'host, cosa richiesta dai daemon per utente:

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
         - --checkpoint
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

   Ogni route richiede un proprio router Traefik che punti alla porta dell'Hub, 7112.

2. Inserisci le impostazioni OAuth2 in `hub/.env` (vedi [OAuth dell'Hub](/it/docs/hub-oauth)).
3. Installa l'unità dell'host, una sola volta, come root:

   ```bash
   sudo renet hub install /path/to/docker-compose.yml
   systemctl daemon-reload && systemctl enable --now rediacc-hub
   ```

## Comandi

| Comando | Scopo |
|---|---|
| `sudo renet hub install <compose-file>` | Crea il servizio dell'host per i servizi con `install_as=systemd` |
| `sudo renet hub uninstall <compose-file>` | Rimuove il servizio. Le data-root degli utenti vengono conservate. |
| `sudo renet hub gc <workspace-dir>` | Rimuove le data-root per utente abbandonate (`--max-age`, `--dry-run`) |
| `renet hub status` | Stato JSON di tutti i container |
| `renet hub stop <username>` | Ferma il container di un utente |

## Flag di avvio

| Flag | Predefinito | Significato |
|---|---|---|
| `--idle-timeout` | `30m` | Sottopone a checkpoint o ferma i container inattivi da più di questo tempo |
| `--max-containers` | `30` | Numero massimo di container simultanei |
| `--checkpoint` | disattivato | Sottopone a checkpoint con CRIU i container inattivi |
| `--container-image` | `ghcr.io/rediacc/devcontainer:latest` | Immagine usata quando nessuna etichetta ne imposta una |
| `--port` | `7112` | Porta di ascolto dell'Hub |

## Correlati

- [Configurazione dell'Hub](/it/docs/hub-configuration): template, limiti, hook e modalità
- [OAuth dell'Hub](/it/docs/hub-oauth): configurazione del provider
- [Operazioni dell'Hub](/it/docs/hub-operations): dashboard, registro di audit e pulizia
- [Networking](/it/docs/networking)
- [Ambienti di sviluppo](/it/docs/development-environments)
