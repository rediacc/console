---
title: "Hub"
description: "Piešķiriet katram lietotājam autentificētu, izolētu konteineru vidi ar savu Docker dēmonu, ko iedarbina pēc pieprasījuma un dīkstāvē noņem, bet darbvieta saglabājas."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14
language: lv
sourceHash: "8c1e52ffb2d03e7e"
sourceCommit: "cb59141ddcf8bcec46738b87c27e23d7fe82c037"
---

# Hub

Hub nodrošina katram lietotājam konteinerizētu vidi aiz OAuth2 pierakstīšanās. Lietotāji atver vienu URL, autentificējas ar jebkuru OAuth2 sniedzēju un nonāk personīgā konteinerā. Konteineri iedarbojas pēc pieprasījuma, katrs lietotājs saņem izolētu Docker dēmonu, un dīkstāvošu konteineru noņem, bet tā darbvieta saglabājas.

Hub konfigurē tikai ar viena pakalpojuma etiķetēm repozitorija failā `docker-compose.yml`. Tas darbojas kā pakalpojums resursdatorā, un ierīcē to instalē ar `sudo renet hub install`, kas ir Rediacc aģenta komanda ierīcē.

## Kā tas darbojas

1. Lietotājs atver `code.example.com` vai jebkuru citu konfigurētu prefiksu.
2. Ja nav sesijas sīkfaila, Hub pāradresē uz OAuth2 sniedzēju.
3. Pēc pierakstīšanās Hub sameklē lietotāja konteineru. Ja tāda nav, tas izveido atsevišķu Docker dēmonu un iedarbina konteineru.
4. Pieprasījumus caur starpniekserveri pārsūta uz šo konteineru.
5. Pēc dīkstāves noildzes konteineru noņem un lietotāja dēmonu aptur, lai atbrīvotu atmiņu. Darbvieta un mājas mape saglabājas. Nākamajā apmeklējuma reizē izveido jaunu konteineru. Faili darbvietā un mājas mapē ir uz vietas. Darbojušos programmu, termināļa sesiju un visa, kas instalēts citur konteinerā, vairs nav.

## Hub iestatīšana

1. Pievienojiet Hub pakalpojumu repozitorija failā `docker-compose.yml`. Etiķete `rediacc.install_as=systemd` to palaiž kā resursdatora pakalpojumu, ko prasa lietotāju dēmoni:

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

   Katram maršrutam vajag savu Traefik maršrutētāju, kas norāda uz Hub portu 7112.

2. Ierakstiet OAuth2 iestatījumus un `HUB_DOMAIN` failā `hub/.env` (skatiet [Hub OAuth](/lv/docs/hub-oauth)). Turpat mainīgajā `HUB_ALLOWED_GROUPS` norādiet arī grupas, kuru dalībnieki drīkst pierakstīties, atdalītas ar komatiem: bez tā Hub noraida ikvienu pierakstīšanos.
3. Vienreiz palaidiet repozitoriju ar `rdc repo up`. Pēc tam ierīcē ar root tiesībām instalējiet resursdatora pakalpojumu. Izpildiet komandu compose faila mapē, jo no turienes tā nolasa repozitorija iestatījumus:

   ```bash
   cd <folder of docker-compose.yml>
   sudo env DOCKER_SOCKET="$DOCKER_SOCKET" REDIACC_NETWORK_ID="$REDIACC_NETWORK_ID" REDIACC_WORKING_DIR="$REDIACC_WORKING_DIR" renet hub install docker-compose.yml
   ```

   `sudo env` paņem līdzi iestatījumus, kas čaulā jau ir, jo `sudo` viens pats tos atmet. Ja trūkst iestatījuma, bez kura Hub nevar startēt, komanda to nosauc un neko neieraksta. Citādi tā arī startē Hub.

## Komandas

| Komanda | Nozīme |
|---|---|
| `sudo renet hub install <compose-file>` | Izveido resursdatora pakalpojumu `install_as=systemd` pakalpojumiem |
| `sudo renet hub uninstall <compose-file>` | Noņem pakalpojumu. Lietotāju datu saknes direktorijus saglabā. |
| `sudo renet hub gc <workspace-dir>` | Noņem pamestos lietotāju datu saknes direktorijus (`--max-age`, `--dry-run`) |
| `sudo renet hub status` | Visu konteineru statuss JSON formātā |
| `sudo renet hub stop <username>` | Aptur viena lietotāja konteineru |
| `sudo renet hub signout <username>` | Nekavējoties izbeidz viena lietotāja pierakstīšanos. `--all` lietotājvārda vietā izbeidz visas pierakstīšanās. |

## Palaišanas karodziņi

| Karodziņš | Noklusējums | Nozīme |
|---|---|---|
| `--idle-timeout` | `30m` | Noņem konteinerus, kas dīkstāvē ilgāk par šo. To darbvieta un mājas mape saglabājas. |
| `--max-containers` | `30` | Maksimālais vienlaicīgo konteineru skaits |
| `--checkpoint` | izslēgts | Šajā versijā nav ietekmes: dīkstāvošu konteineru noņem, un tā darbvieta saglabājas |
| `--container-image` | `ghcr.io/rediacc/devcontainer:latest` | Attēls, ko izmanto, ja neviena etiķete to nenorāda |
| `--port` | `7112` | Hub klausīšanās ports |

## Saistītās lapas

- [Hub konfigurēšana](/lv/docs/hub-configuration): veidnes, ierobežojumi, āķi un režīmi
- [Hub OAuth](/lv/docs/hub-oauth): sniedzēja iestatīšana
- [Hub ekspluatācija](/lv/docs/hub-operations): informācijas panelis, audita žurnāls un tīrīšana
- [Tīkls](/lv/docs/networking)
- [Izstrādes vides](/lv/docs/development-environments)
