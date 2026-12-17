---
title: "Hub"
description: "Jedem Benutzer eine authentifizierte, isolierte Container-Umgebung mit eigenem Docker-Daemon geben, bei Bedarf gestartet und im Leerlauf per Checkpoint gesichert."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14
language: de
sourceHash: "e6b810a3d351c5ba"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Hub

Der Hub stellt Container-Umgebungen pro Benutzer hinter einer OAuth2-Anmeldung bereit. Benutzer öffnen eine URL, authentifizieren sich bei einem beliebigen OAuth2-Anbieter und landen in einem persönlichen Container. Container starten bei Bedarf, jeder Benutzer erhält einen isolierten Docker-Daemon, und Sitzungen im Leerlauf werden mit CRIU per Checkpoint gesichert, sodass sie in Sekunden fortgesetzt werden.

Der Hub wird vollständig über Labels an einem Dienst in der `docker-compose.yml` eines Repositorys konfiguriert. Er läuft als Dienst auf dem Host und wird auf der Maschine mit `sudo renet hub install` installiert.

## Wie er funktioniert

1. Ein Benutzer öffnet `code.example.com` oder ein anderes konfiguriertes Präfix.
2. Ohne Sitzungs-Cookie leitet der Hub zum OAuth2-Anbieter weiter.
3. Nach der Anmeldung sucht der Hub den Container des Benutzers. Existiert keiner, legt er einen eigenen Docker-Daemon an und startet den Container.
4. Anfragen werden an diesen Container weitergeleitet.
5. Nach dem Leerlauf-Timeout wird der Container per Checkpoint gesichert, und der Daemon des Benutzers stoppt, um Speicher freizugeben. Die nächste Anmeldung stellt beides wieder her.

## Einen Hub einrichten

1. Fügen Sie den Hub-Dienst zur `docker-compose.yml` des Repositorys hinzu. Das Label `rediacc.install_as=systemd` führt ihn als Host-Dienst aus, was Daemons pro Benutzer voraussetzen:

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

   Jede Route braucht einen eigenen Traefik-Router, der auf den Port des Hubs zeigt, 7112.

2. Tragen Sie die OAuth2-Einstellungen in `hub/.env` ein (siehe [Hub-OAuth](/de/docs/hub-oauth)).
3. Installieren Sie die Host-Unit einmalig als Root:

   ```bash
   sudo renet hub install /path/to/docker-compose.yml
   systemctl daemon-reload && systemctl enable --now rediacc-hub
   ```

## Befehle

| Befehl | Zweck |
|---|---|
| `sudo renet hub install <compose-file>` | Den Host-Dienst für die Dienste mit `install_as=systemd` anlegen |
| `sudo renet hub uninstall <compose-file>` | Den Dienst entfernen. Data-Roots der Benutzer bleiben erhalten. |
| `sudo renet hub gc <workspace-dir>` | Verwaiste Data-Roots pro Benutzer entfernen (`--max-age`, `--dry-run`) |
| `renet hub status` | JSON-Status aller Container |
| `renet hub stop <username>` | Den Container eines Benutzers stoppen |

## Start-Flags

| Flag | Standard | Bedeutung |
|---|---|---|
| `--idle-timeout` | `30m` | Container, die länger im Leerlauf sind, per Checkpoint sichern oder stoppen |
| `--max-containers` | `30` | Maximale Zahl gleichzeitiger Container |
| `--checkpoint` | aus | Leerlaufende Container mit CRIU per Checkpoint sichern |
| `--container-image` | `ghcr.io/rediacc/devcontainer:latest` | Image, das verwendet wird, wenn kein Label eines setzt |
| `--port` | `7112` | Listen-Port des Hubs |

## Verwandte Themen

- [Hub-Konfiguration](/de/docs/hub-configuration): Vorlagen, Limits, Hooks und Modi
- [Hub-OAuth](/de/docs/hub-oauth): Einrichtung des Anbieters
- [Hub-Betrieb](/de/docs/hub-operations): Dashboard, Audit-Log und Bereinigung
- [Netzwerk](/de/docs/networking)
- [Entwicklungsumgebungen](/de/docs/development-environments)
