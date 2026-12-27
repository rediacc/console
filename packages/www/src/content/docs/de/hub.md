---
title: "Hub"
description: "Jedem Benutzer eine authentifizierte, isolierte Container-Umgebung mit eigenem Docker-Daemon geben, bei Bedarf gestartet und im Leerlauf entfernt, während der Workspace erhalten bleibt."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14
language: de
sourceHash: "8c1e52ffb2d03e7e"
sourceCommit: "9cebff837d5360aba50bc00c0bc44c2db97a84df"
---

# Hub

Der Hub stellt Container-Umgebungen pro Benutzer hinter einer OAuth2-Anmeldung bereit. Benutzer öffnen eine URL, authentifizieren sich bei einem beliebigen OAuth2-Anbieter und landen in einem persönlichen Container. Container starten bei Bedarf, jeder Benutzer erhält einen isolierten Docker-Daemon, und ein Container im Leerlauf wird entfernt, während sein Workspace erhalten bleibt.

Der Hub wird vollständig über Labels an einem Dienst in der `docker-compose.yml` eines Repositorys konfiguriert. Er läuft als Dienst auf dem Host und wird auf der Maschine mit `sudo renet hub install` installiert, einem Befehl des Rediacc-Agenten auf der Maschine.

## Wie er funktioniert

1. Ein Benutzer öffnet `code.example.com` oder ein anderes konfiguriertes Präfix.
2. Ohne Sitzungs-Cookie leitet der Hub zum OAuth2-Anbieter weiter.
3. Nach der Anmeldung sucht der Hub den Container des Benutzers. Existiert keiner, legt er einen eigenen Docker-Daemon an und startet den Container.
4. Anfragen werden an diesen Container weitergeleitet.
5. Nach dem Leerlauf-Timeout wird der Container entfernt, und der Daemon des Benutzers stoppt, um Speicher freizugeben. Der Workspace und der Home-Ordner bleiben erhalten. Der nächste Aufruf legt einen neuen Container an. Die Dateien im Workspace und im Home-Ordner sind da. Laufende Programme, Terminalsitzungen und alles, was an anderer Stelle im Container installiert wurde, sind nicht mehr da.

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

2. Tragen Sie die OAuth2-Einstellungen und `HUB_DOMAIN` in `hub/.env` ein (siehe [Hub-OAuth](/de/docs/hub-oauth)). Setzen Sie dort auch `HUB_ALLOWED_GROUPS` auf die Gruppen, deren Mitglieder sich anmelden dürfen, durch Kommas getrennt: Ohne diese Variable lehnt der Hub jede Anmeldung ab.
3. Starten Sie das Repository einmal mit `rdc repo up`. Installieren Sie dann den Host-Dienst als Root auf der Maschine. Führen Sie den Befehl im Ordner der Compose-Datei aus, denn er liest die Einstellungen des Repositorys von dort:

   ```bash
   cd <folder of docker-compose.yml>
   sudo env DOCKER_SOCKET="$DOCKER_SOCKET" REDIACC_NETWORK_ID="$REDIACC_NETWORK_ID" REDIACC_WORKING_DIR="$REDIACC_WORKING_DIR" renet hub install docker-compose.yml
   ```

   `sudo env` übernimmt die Einstellungen, die die Shell bereits hat, denn `sudo` allein verwirft sie. Fehlt eine Einstellung, ohne die der Hub nicht starten kann, nennt der Befehl sie und schreibt nichts. Andernfalls startet er auch den Hub.

## Befehle

| Befehl | Zweck |
|---|---|
| `sudo renet hub install <compose-file>` | Den Host-Dienst für die Dienste mit `install_as=systemd` anlegen |
| `sudo renet hub uninstall <compose-file>` | Den Dienst entfernen. Data-Roots der Benutzer bleiben erhalten. |
| `sudo renet hub gc <workspace-dir>` | Verwaiste Data-Roots pro Benutzer entfernen (`--max-age`, `--dry-run`) |
| `sudo renet hub status` | JSON-Status aller Container |
| `sudo renet hub stop <username>` | Den Container eines Benutzers stoppen |
| `sudo renet hub signout <username>` | Einen Benutzer sofort abmelden. `--all` anstelle des Benutzernamens meldet alle Benutzer ab. |

## Start-Flags

| Flag | Standard | Bedeutung |
|---|---|---|
| `--idle-timeout` | `30m` | Container entfernen, die länger im Leerlauf sind. Ihr Workspace und ihr Home-Ordner bleiben erhalten. |
| `--max-containers` | `30` | Maximale Zahl gleichzeitiger Container |
| `--checkpoint` | aus | Ohne Wirkung in dieser Version: Ein Container im Leerlauf wird entfernt, und sein Workspace bleibt erhalten |
| `--container-image` | `ghcr.io/rediacc/devcontainer:latest` | Image, das verwendet wird, wenn kein Label eines setzt |
| `--port` | `7112` | Listen-Port des Hubs |

## Verwandte Themen

- [Hub-Konfiguration](/de/docs/hub-configuration): Vorlagen, Limits, Hooks und Modi
- [Hub-OAuth](/de/docs/hub-oauth): Einrichtung des Anbieters
- [Hub-Betrieb](/de/docs/hub-operations): Dashboard, Audit-Log und Bereinigung
- [Netzwerk](/de/docs/networking)
- [Entwicklungsumgebungen](/de/docs/development-environments)
