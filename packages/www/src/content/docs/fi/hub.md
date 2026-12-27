---
title: "Hub"
description: "Anna jokaiselle käyttäjälle todennettu, eristetty konttiympäristö omalla Docker-daemonilla, joka käynnistetään tarvittaessa ja poistetaan, kun sitä ei käytetä, mutta työtila säilyy."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14
language: fi
sourceHash: "8c1e52ffb2d03e7e"
sourceCommit: "9cebff837d5360aba50bc00c0bc44c2db97a84df"
---

# Hub

Hub tarjoaa käyttäjäkohtaiset konttiympäristöt OAuth2-kirjautumisen takana. Käyttäjät avaavat yhden URL-osoitteen, todentautuvat millä tahansa OAuth2-palveluntarjoajalla ja päätyvät henkilökohtaiseen konttiin. Kontit käynnistetään tarvittaessa, jokaisella käyttäjällä on eristetty Docker-daemon, ja käyttämätön kontti poistetaan, mutta sen työtila säilyy.

Hub määritetään kokonaan yhden palvelun labeleilla säilön `docker-compose.yml`-tiedostossa. Se toimii isäntäkoneen palveluna, joka asennetaan koneelle koneen Rediacc-agentin komennolla `sudo renet hub install`.

## Näin se toimii

1. Käyttäjä avaa osoitteen `code.example.com` tai osoitteen, jossa on jokin muu määritetty etuliite.
2. Ilman istuntoevästettä Hub ohjaa OAuth2-palveluntarjoajalle.
3. Kirjautumisen jälkeen Hub etsii käyttäjän kontin. Jos sitä ei ole, se luo oman Docker-daemonin ja käynnistää kontin.
4. Pyynnöt välitetään tuohon konttiin.
5. Toimettomuuden aikakatkaisun jälkeen kontti poistetaan ja käyttäjän daemon pysähtyy muistin vapauttamiseksi. Työtila ja kotikansio säilyvät. Seuraava käynti sivulla luo uuden kontin. Työtilassa ja kotikansiossa olevat tiedostot ovat tallella. Käynnissä olleet ohjelmat, pääteistunnot ja kaikki muualle konttiin asennettu eivät ole tallella.

## Hubin käyttöönotto

1. Lisää Hub-palvelu säilön `docker-compose.yml`-tiedostoon. Label `rediacc.install_as=systemd` ajaa sen isäntäkoneen palveluna, mitä käyttäjäkohtaiset daemonit edellyttävät:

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

   Jokainen reitti tarvitsee oman Traefik-reitittimensä, joka osoittaa Hubin porttiin 7112.

2. Lisää OAuth2-asetukset ja `HUB_DOMAIN` tiedostoon `hub/.env` (katso [Hubin OAuth](/fi/docs/hub-oauth)). Aseta samaan tiedostoon myös `HUB_ALLOWED_GROUPS` eli ryhmät, joiden jäsenet saavat kirjautua, pilkuilla erotettuina: ilman sitä Hub hylkää jokaisen kirjautumisen.
3. Käynnistä säilö kerran komennolla `rdc repo up`. Asenna sitten isäntäkoneen palvelu koneelle root-käyttäjänä. Aja komento compose-tiedoston kansiossa, koska se lukee säilön asetukset sieltä:

   ```bash
   cd <folder of docker-compose.yml>
   sudo env DOCKER_SOCKET="$DOCKER_SOCKET" REDIACC_NETWORK_ID="$REDIACC_NETWORK_ID" REDIACC_WORKING_DIR="$REDIACC_WORKING_DIR" renet hub install docker-compose.yml
   ```

   `sudo env` ottaa mukaan asetukset, jotka komentotulkilla jo on, koska pelkkä `sudo` pudottaa ne pois. Kun puuttuu asetus, jota ilman Hub ei voi käynnistyä, komento nimeää sen eikä kirjoita mitään. Muuten se myös käynnistää Hubin.

## Komennot

| Komento | Tarkoitus |
|---|---|
| `sudo renet hub install <compose-file>` | Luo isäntäkoneen palvelu `install_as=systemd`-palveluille |
| `sudo renet hub uninstall <compose-file>` | Poista palvelu. Käyttäjien datahakemistot säilytetään. |
| `sudo renet hub gc <workspace-dir>` | Poista hylätyt käyttäjäkohtaiset datahakemistot (`--max-age`, `--dry-run`) |
| `sudo renet hub status` | Kaikkien konttien tila JSON-muodossa |
| `sudo renet hub stop <username>` | Pysäytä yhden käyttäjän kontti |
| `sudo renet hub signout <username>` | Päätä yhden käyttäjän kirjautuminen heti. Kun käyttäjänimen tilalla on `--all`, kaikki kirjautumiset päättyvät. |

## Käynnistysvalitsimet

| Valitsin | Oletus | Merkitys |
|---|---|---|
| `--idle-timeout` | `30m` | Poista kontit, jotka ovat olleet käyttämättä tätä pidempään. Niiden työtila ja kotikansio säilyvät. |
| `--max-containers` | `30` | Samanaikaisten konttien enimmäismäärä |
| `--checkpoint` | off | Ei vaikutusta tässä versiossa: käyttämätön kontti poistetaan ja sen työtila säilyy |
| `--container-image` | `ghcr.io/rediacc/devcontainer:latest` | Levykuva, jota käytetään, kun mikään label ei määrää sitä |
| `--port` | `7112` | Hubin kuunteluportti |

## Aiheeseen liittyvää

- [Hubin konfigurointi](/fi/docs/hub-configuration): mallipohjat, rajat, koukut ja tilat
- [Hubin OAuth](/fi/docs/hub-oauth): palveluntarjoajan määritys
- [Hubin ylläpito](/fi/docs/hub-operations): koontinäyttö, auditointiloki ja siivous
- [Verkko](/fi/docs/networking)
- [Kehitysympäristöt](/fi/docs/development-environments)
