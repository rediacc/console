---
title: "Hub"
description: "Giv hver bruger et isoleret containermiljø med login og egen Docker-daemon, som startes efter behov og fjernes ved inaktivitet, mens arbejdsområdet bevares."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14
language: da
sourceHash: "8c1e52ffb2d03e7e"
sourceCommit: "cb59141ddcf8bcec46738b87c27e23d7fe82c037"
---

# Hub

Hub giver hver bruger sit eget containeriserede miljø bag OAuth2-login. Brugerne åbner én URL, logger ind hos en hvilken som helst OAuth2-udbyder og lander i en personlig container. Containerne startes efter behov, hver bruger får en isoleret Docker-daemon, og en inaktiv container fjernes, mens dens arbejdsområde bevares.

Hub konfigureres udelukkende med labels på én tjeneste i et repositorys `docker-compose.yml`. Den kører som en tjeneste på værten, installeret på maskinen med `sudo renet hub install`, en kommando i Rediacc-agenten på maskinen.

## Sådan virker det

1. En bruger åbner `code.example.com` eller et andet konfigureret præfiks.
2. Uden en sessionscookie omdirigerer Hub til OAuth2-udbyderen.
3. Efter login finder Hub brugerens container. Findes der ingen, opretter den en dedikeret Docker-daemon og starter containeren.
4. Anmodningerne videresendes til den container.
5. Efter timeout ved inaktivitet fjernes containeren, og brugerens daemon stopper for at frigøre hukommelse. Arbejdsområdet og hjemmemappen bevares. Næste besøg opretter en ny container. Filerne i arbejdsområdet og i hjemmemappen er der. Kørende programmer, terminalsessioner og alt, der er installeret andre steder i containeren, er der ikke.

## Opsæt en Hub

1. Føj Hub-tjenesten til repositoryets `docker-compose.yml`. Labelen `rediacc.install_as=systemd` kører den som en tjeneste på værten, hvilket daemons pr. bruger kræver:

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

   Hver rute skal have sin egen Traefik-router, der peger på Hub-porten 7112.

2. Læg OAuth2-indstillingerne og `HUB_DOMAIN` i `hub/.env` (se [OAuth i Hub](/da/docs/hub-oauth)). Sæt også `HUB_ALLOWED_GROUPS` der til de grupper, hvis medlemmer må logge ind, adskilt af kommaer: uden den afviser Hub alle logins.
3. Start repositoryet én gang med `rdc repo up`. Installer derefter værtstjenesten på maskinen som root. Kør kommandoen i mappen med compose-filen, fordi den læser repositoryets indstillinger derfra:

   ```bash
   cd <folder of docker-compose.yml>
   sudo env DOCKER_SOCKET="$DOCKER_SOCKET" REDIACC_NETWORK_ID="$REDIACC_NETWORK_ID" REDIACC_WORKING_DIR="$REDIACC_WORKING_DIR" renet hub install docker-compose.yml
   ```

   `sudo env` tager de indstillinger med, som shellen allerede har, fordi `sudo` alene smider dem væk. Mangler der en indstilling, som Hub ikke kan starte uden, nævner kommandoen den og skriver ingenting. Ellers starter den også Hub.

## Kommandoer

| Kommando | Formål |
|---|---|
| `sudo renet hub install <compose-file>` | Opretter tjenesten på værten for tjenesterne med `install_as=systemd` |
| `sudo renet hub uninstall <compose-file>` | Fjerner tjenesten. Brugernes data-roots bevares. |
| `sudo renet hub gc <workspace-dir>` | Fjerner forladte data-roots pr. bruger (`--max-age`, `--dry-run`) |
| `sudo renet hub status` | JSON-status for alle containere |
| `sudo renet hub stop <username>` | Stopper én brugers container |
| `sudo renet hub signout <username>` | Afslutter én brugers login med det samme. `--all` i stedet for brugernavnet afslutter alle logins. |

## Startflag

| Flag | Standard | Betydning |
|---|---|---|
| `--idle-timeout` | `30m` | Fjern containere, der har været inaktive længere end dette. Deres arbejdsområde og hjemmemappe bevares. |
| `--max-containers` | `30` | Maksimalt antal samtidige containere |
| `--checkpoint` | fra | Ingen virkning i denne version: en inaktiv container fjernes, og dens arbejdsområde bevares |
| `--container-image` | `ghcr.io/rediacc/devcontainer:latest` | Image, der bruges, når ingen label angiver et |
| `--port` | `7112` | Porten, Hub lytter på |

## Relateret

- [Konfiguration af Hub](/da/docs/hub-configuration): skabeloner, grænser, hooks og tilstande
- [OAuth i Hub](/da/docs/hub-oauth): opsætning af udbyder
- [Drift af Hub](/da/docs/hub-operations): dashboard, revisionslog og oprydning
- [Netværk](/da/docs/networking)
- [Udviklingsmiljøer](/da/docs/development-environments)
