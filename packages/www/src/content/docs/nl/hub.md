---
title: "Hub"
description: "Geef elke gebruiker een geauthenticeerde, geïsoleerde containeromgeving met een eigen Docker-daemon, die op verzoek start en bij inactiviteit wordt verwijderd, terwijl de werkruimte blijft bestaan."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14
language: nl
sourceHash: "8c1e52ffb2d03e7e"
sourceCommit: "9cebff837d5360aba50bc00c0bc44c2db97a84df"
---

# Hub

De Hub biedt per gebruiker een omgeving in een container achter een OAuth2-login. Gebruikers openen één URL, loggen in bij een willekeurige OAuth2-provider en komen in een persoonlijke container. Containers starten op verzoek, elke gebruiker krijgt een geïsoleerde Docker-daemon, en een inactieve container wordt verwijderd, terwijl de werkruimte blijft bestaan.

De Hub wordt volledig geconfigureerd met labels op één dienst in het `docker-compose.yml`-bestand van een repository. De Hub draait als dienst op de host en wordt op de machine geïnstalleerd met `sudo renet hub install`, een opdracht van de Rediacc-agent op de machine.

## Hoe het werkt

1. Een gebruiker opent `code.example.com`, of een ander geconfigureerd voorvoegsel.
2. Zonder sessiecookie stuurt de Hub door naar de OAuth2-provider.
3. Na de login zoekt de Hub de container van de gebruiker. Is er geen, dan maakt de Hub een eigen Docker-daemon aan en start de container.
4. Verzoeken worden via een proxy naar die container gestuurd.
5. Na de time-out voor inactiviteit wordt de container verwijderd en stopt de daemon van de gebruiker om geheugen vrij te maken. De werkruimte en de thuismap blijven bestaan. Bij het volgende bezoek wordt een nieuwe container aangemaakt. De bestanden in de werkruimte en in de thuismap zijn er. Draaiende programma's, terminalsessies en alles wat elders in de container is geïnstalleerd, zijn er niet meer.

## Een Hub instellen

1. Voeg de Hub-dienst toe aan het `docker-compose.yml`-bestand van de repository. Het label `rediacc.install_as=systemd` laat de Hub als hostdienst draaien, wat nodig is voor daemons per gebruiker:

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

   Elke route heeft een eigen Traefik-router nodig die naar poort 7112 van de Hub wijst.

2. Zet de OAuth2-instellingen en `HUB_DOMAIN` in `hub/.env` (zie [Hub OAuth](/nl/docs/hub-oauth)). Stel daar ook `HUB_ALLOWED_GROUPS` in op de groepen waarvan de leden mogen inloggen, gescheiden door komma's: zonder deze variabele weigert de Hub elke login.
3. Start de repository eenmaal met `rdc repo up`. Installeer daarna als root de hostdienst op de machine. Voer de opdracht uit in de map van het compose-bestand, omdat die daar de instellingen van de repository leest:

   ```bash
   cd <folder of docker-compose.yml>
   sudo env DOCKER_SOCKET="$DOCKER_SOCKET" REDIACC_NETWORK_ID="$REDIACC_NETWORK_ID" REDIACC_WORKING_DIR="$REDIACC_WORKING_DIR" renet hub install docker-compose.yml
   ```

   `sudo env` neemt de instellingen mee die de shell al heeft, omdat `sudo` alleen ze weglaat. Ontbreekt een instelling zonder welke de Hub niet kan starten, dan noemt de opdracht die en schrijft niets weg. Anders start de opdracht ook de Hub.

## Opdrachten

| Opdracht | Doel |
|---|---|
| `sudo renet hub install <compose-file>` | De hostdienst aanmaken voor de diensten met `install_as=systemd` |
| `sudo renet hub uninstall <compose-file>` | De dienst verwijderen. De data-roots van gebruikers blijven behouden. |
| `sudo renet hub gc <workspace-dir>` | Achtergebleven data-roots per gebruiker verwijderen (`--max-age`, `--dry-run`) |
| `sudo renet hub status` | Status van alle containers als JSON |
| `sudo renet hub stop <username>` | De container van één gebruiker stoppen |
| `sudo renet hub signout <username>` | De login van één gebruiker meteen beëindigen. `--all` in plaats van de gebruikersnaam beëindigt elke login. |

## Startopties

| Optie | Standaard | Betekenis |
|---|---|---|
| `--idle-timeout` | `30m` | Containers verwijderen die langer dan dit inactief zijn. Hun werkruimte en thuismap blijven bestaan. |
| `--max-containers` | `30` | Maximum aantal gelijktijdige containers |
| `--checkpoint` | off | Geen effect in deze versie: een inactieve container wordt verwijderd en de werkruimte blijft bestaan |
| `--container-image` | `ghcr.io/rediacc/devcontainer:latest` | Image die wordt gebruikt als geen label er een instelt |
| `--port` | `7112` | Poort waarop de Hub luistert |

## Gerelateerd

- [Hub configureren](/nl/docs/hub-configuration): sjablonen, limieten, hooks en modi
- [Hub OAuth](/nl/docs/hub-oauth): de provider instellen
- [Beheer van de Hub](/nl/docs/hub-operations): dashboard, auditlogboek en opruimen
- [Netwerken](/nl/docs/networking)
- [Ontwikkelomgevingen](/nl/docs/development-environments)
