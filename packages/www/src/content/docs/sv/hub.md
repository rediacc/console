---
title: Hub
description: Ge varje användare en autentiserad, isolerad containermiljö med en egen Docker-daemon, som startas vid behov och tas bort när den är inaktiv, medan arbetsytan finns kvar.
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14
language: sv
sourceHash: "8c1e52ffb2d03e7e"
sourceCommit: "9cebff837d5360aba50bc00c0bc44c2db97a84df"
---

# Hub

Hub ger varje användare en egen containermiljö bakom inloggning med OAuth2. Användarna öppnar en URL, autentiserar sig hos valfri OAuth2-leverantör och hamnar i en personlig container. Containrar startas vid behov, varje användare får en isolerad Docker-daemon, och en inaktiv container tas bort medan dess arbetsyta finns kvar.

Hub konfigureras helt med etiketter på en tjänst i ett repositorys `docker-compose.yml`. Den körs som en tjänst på värden och installeras på maskinen med `sudo renet hub install`, ett kommando i Rediacc-agenten på maskinen.

## Så fungerar det

1. En användare öppnar `code.example.com`, eller något annat konfigurerat prefix.
2. Utan sessionskaka skickar Hub vidare till OAuth2-leverantören.
3. Efter inloggningen letar Hub upp användarens container. Om ingen finns skapar den en egen Docker-daemon och startar containern.
4. Förfrågningar skickas vidare till den containern.
5. När tidsgränsen för inaktivitet har passerat tas containern bort och användarens daemon stoppas för att frigöra minne. Arbetsytan och hemmappen finns kvar. Nästa besök skapar en ny container. Filerna i arbetsytan och i hemmappen finns där. Program som kördes, terminalsessioner och allt som har installerats på andra ställen i containern finns inte kvar.

## Sätt upp en Hub

1. Lägg till Hub-tjänsten i repositoryts `docker-compose.yml`. Etiketten `rediacc.install_as=systemd` kör den som en tjänst på värden, vilket daemoner per användare kräver:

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

   Varje rutt behöver en egen Traefik-router som pekar på Hub-porten, 7112.

2. Lägg OAuth2-inställningarna och `HUB_DOMAIN` i `hub/.env` (se [OAuth för Hub](/sv/docs/hub-oauth)). Sätt även `HUB_ALLOWED_GROUPS` där, till de grupper vars medlemmar får logga in, åtskilda med kommatecken: utan den avvisar Hub varje inloggning.
3. Starta repositoryt en gång med `rdc repo up`. Installera sedan värdtjänsten på maskinen, som root. Kör kommandot i mappen med compose-filen, eftersom det läser repositoryts inställningar därifrån:

   ```bash
   cd <folder of docker-compose.yml>
   sudo env DOCKER_SOCKET="$DOCKER_SOCKET" REDIACC_NETWORK_ID="$REDIACC_NETWORK_ID" REDIACC_WORKING_DIR="$REDIACC_WORKING_DIR" renet hub install docker-compose.yml
   ```

   `sudo env` tar med de inställningar som skalet redan har, eftersom enbart `sudo` tar bort dem. Om en inställning saknas som Hub inte kan starta utan, anger kommandot den och skriver ingenting. Annars startar det också Hub.

## Kommandon

| Kommando | Syfte |
|---|---|
| `sudo renet hub install <compose-file>` | Skapa tjänsten på värden för tjänsterna med `install_as=systemd` |
| `sudo renet hub uninstall <compose-file>` | Ta bort tjänsten. Användarnas datarötter behålls. |
| `sudo renet hub gc <workspace-dir>` | Ta bort övergivna datarötter per användare (`--max-age`, `--dry-run`) |
| `sudo renet hub status` | Status för alla containrar som JSON |
| `sudo renet hub stop <username>` | Stoppa en användares container |
| `sudo renet hub signout <username>` | Logga ut en användare direkt. `--all` i stället för användarnamnet loggar ut alla användare. |

## Startflaggor

| Flagga | Standard | Betydelse |
|---|---|---|
| `--idle-timeout` | `30m` | Ta bort containrar som varit inaktiva längre än så. Deras arbetsyta och hemmapp finns kvar. |
| `--max-containers` | `30` | Högsta antal samtidiga containrar |
| `--checkpoint` | av | Ingen effekt i den här versionen: en inaktiv container tas bort och dess arbetsyta finns kvar |
| `--container-image` | `ghcr.io/rediacc/devcontainer:latest` | Avbildning som används när ingen etikett anger någon |
| `--port` | `7112` | Port som Hub lyssnar på |

## Relaterat

- [Konfiguration av Hub](/sv/docs/hub-configuration): mallar, gränser, hooks och lägen
- [OAuth för Hub](/sv/docs/hub-oauth): inställning av leverantören
- [Drift av Hub](/sv/docs/hub-operations): instrumentpanel, granskningslogg och rensning
- [Nätverk](/sv/docs/networking)
- [Utvecklingsmiljöer](/sv/docs/development-environments)
