---
title: "Hub"
description: "Anna igale kasutajale autenditud, eraldatud konteinerikeskkond oma Dockeri deemoniga, mis käivitub nõudmisel ja mis jõudeolekus eemaldatakse, tööruum aga jääb alles."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14
language: et
sourceHash: "8c1e52ffb2d03e7e"
sourceCommit: "9cebff837d5360aba50bc00c0bc44c2db97a84df"
---

# Hub

Hub pakub kasutajapõhiseid konteineriseeritud keskkondi OAuth2 sisselogimise taga. Kasutajad avavad ühe URL-i, autentivad mis tahes OAuth2 pakkujaga ja jõuavad isiklikku konteinerisse. Konteinerid käivituvad nõudmisel, iga kasutaja saab eraldatud Dockeri deemoni ning jõudeolev konteiner eemaldatakse, kuid selle tööruum jääb alles.

Hub seadistatakse täielikult siltidega ühel teenusel hoidla failis `docker-compose.yml`. See töötab hostis teenusena ja paigaldatakse masinasse käsuga `sudo renet hub install`, mis on masinas töötava Rediacci agendi käsk.

## Kuidas see töötab

1. Kasutaja avab `code.example.com` või mõne muu seadistatud eesliite.
2. Ilma seansiküpsiseta suunab Hub OAuth2 pakkuja juurde.
3. Pärast sisselogimist leiab Hub kasutaja konteineri. Kui seda pole, loob see pühendatud Dockeri deemoni ja käivitab konteineri.
4. Päringud proksitakse sellesse konteinerisse.
5. Pärast jõudeoleku ajalõppu konteiner eemaldatakse ja kasutaja deemon peatub, et mälu vabastada. Tööruum ja kodukaust jäävad alles. Järgmine külastus loob uue konteineri. Tööruumis ja kodukaustas olevad failid on olemas. Töötanud programme, terminaliseansse ega midagi mujale konteinerisse paigaldatut aga pole.

## Hubi seadistamine

1. Lisa Hubi teenus hoidla faili `docker-compose.yml`. Silt `rediacc.install_as=systemd` käivitab selle hosti teenusena, mida kasutajapõhised deemonid nõuavad:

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

   Iga marsruut vajab oma Traefiki ruuterit, mis osutab Hubi pordile 7112.

2. Pane OAuth2 seaded ja `HUB_DOMAIN` faili `hub/.env` (vt [Hubi OAuth](/et/docs/hub-oauth)). Pane seal muutujasse `HUB_ALLOWED_GROUPS` ka rühmad, mille liikmed võivad sisse logida, komadega eraldatud: ilma selleta keeldub Hub igast sisselogimisest.
3. Käivita hoidla üks kord käsuga `rdc repo up`. Seejärel paigalda masinasse hosti teenus, juurena. Käivita käsk compose-faili kaustas, sest see loeb hoidla seaded sealt:

   ```bash
   cd <folder of docker-compose.yml>
   sudo env DOCKER_SOCKET="$DOCKER_SOCKET" REDIACC_NETWORK_ID="$REDIACC_NETWORK_ID" REDIACC_WORKING_DIR="$REDIACC_WORKING_DIR" renet hub install docker-compose.yml
   ```

   `sudo env` võtab kaasa seaded, mis kestal juba on, sest `sudo` üksinda jätab need kõrvale. Kui puudub seade, ilma milleta Hub käivituda ei saa, nimetab käsk selle ega kirjuta midagi. Muul juhul käivitab see ka Hubi.

## Käsud

| Käsk | Otstarve |
|---|---|
| `sudo renet hub install <compose-file>` | Loo hosti teenus teenustele `install_as=systemd` |
| `sudo renet hub uninstall <compose-file>` | Eemalda teenus. Kasutajate andmejuured säilitatakse. |
| `sudo renet hub gc <workspace-dir>` | Eemalda maha jäetud kasutajapõhised andmejuured (`--max-age`, `--dry-run`) |
| `sudo renet hub status` | Kõigi konteinerite JSON-olek |
| `sudo renet hub stop <username>` | Peata ühe kasutaja konteiner |
| `sudo renet hub signout <username>` | Logi üks kasutaja kohe välja. `--all` kasutajanime asemel logib välja kõik kasutajad. |

## Käivituslipud

| Lipp | Vaikimisi | Tähendus |
|---|---|---|
| `--idle-timeout` | `30m` | Eemalda konteinerid, mis on sellest kauem jõude olnud. Nende tööruum ja kodukaust jäävad alles. |
| `--max-containers` | `30` | Samaaegsete konteinerite maksimum |
| `--checkpoint` | väljas | Selles versioonis mõju puudub: jõudeolev konteiner eemaldatakse ja selle tööruum jääb alles |
| `--container-image` | `ghcr.io/rediacc/devcontainer:latest` | Tõmmis, mida kasutatakse, kui ükski silt seda ei sea |
| `--port` | `7112` | Hubi kuulamisport |

## Seotud

- [Hubi konfiguratsioon](/et/docs/hub-configuration): mallid, piirangud, konksud ja režiimid
- [Hubi OAuth](/et/docs/hub-oauth): pakkuja seadistus
- [Hubi tegevus](/et/docs/hub-operations): töölaud, auditilogi ja puhastus
- [Võrgundus](/et/docs/networking)
- [Arenduskeskkonnad, mis käivituvad sekunditega](/et/docs/development-environments)
