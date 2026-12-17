---
title: "Hub"
description: "Anna igale kasutajale autenditud, eraldatud konteinerikeskkond oma Dockeri deemoniga, mis käivitub nõudmisel ja millest tehakse jõudeolekus kontrollpunkt."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14
language: et
sourceHash: "e6b810a3d351c5ba"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Hub

Hub pakub kasutajapõhiseid konteineriseeritud keskkondi OAuth2 sisselogimise taga. Kasutajad avavad ühe URL-i, autentivad mis tahes OAuth2 pakkujaga ja jõuavad isiklikku konteinerisse. Konteinerid käivituvad nõudmisel, iga kasutaja saab eraldatud Dockeri deemoni ning jõudeolevatest seanssidest tehakse CRIU-ga kontrollpunkt, et need jätkuksid sekunditega.

Hub seadistatakse täielikult siltidega ühel teenusel hoidla failis `docker-compose.yml`. See töötab hostis teenusena ja paigaldatakse masinasse käsuga `sudo renet hub install`.

## Kuidas see töötab

1. Kasutaja avab `code.example.com` või mõne muu seadistatud eesliite.
2. Ilma seansiküpsiseta suunab Hub OAuth2 pakkuja juurde.
3. Pärast sisselogimist leiab Hub kasutaja konteineri. Kui seda pole, loob see pühendatud Dockeri deemoni ja käivitab konteineri.
4. Päringud proksitakse sellesse konteinerisse.
5. Pärast jõudeoleku ajalõppu tehakse konteinerist kontrollpunkt ja kasutaja deemon peatub, et mälu vabastada. Järgmine sisselogimine taastab mõlemad.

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

   Iga marsruut vajab oma Traefiki ruuterit, mis osutab Hubi pordile 7112.

2. Pane OAuth2 seaded faili `hub/.env` (vt [Hubi OAuth](/et/docs/hub-oauth)).
3. Paigalda hosti üksus, üks kord, juurena:

   ```bash
   sudo renet hub install /path/to/docker-compose.yml
   systemctl daemon-reload && systemctl enable --now rediacc-hub
   ```

## Käsud

| Käsk | Otstarve |
|---|---|
| `sudo renet hub install <compose-file>` | Loo hosti teenus teenustele `install_as=systemd` |
| `sudo renet hub uninstall <compose-file>` | Eemalda teenus. Kasutajate andmejuured säilitatakse. |
| `sudo renet hub gc <workspace-dir>` | Eemalda maha jäetud kasutajapõhised andmejuured (`--max-age`, `--dry-run`) |
| `renet hub status` | Kõigi konteinerite JSON-olek |
| `renet hub stop <username>` | Peata ühe kasutaja konteiner |

## Käivituslipud

| Lipp | Vaikimisi | Tähendus |
|---|---|---|
| `--idle-timeout` | `30m` | Tee kontrollpunkt või peata konteinerid, mis on sellest kauem jõude olnud |
| `--max-containers` | `30` | Samaaegsete konteinerite maksimum |
| `--checkpoint` | väljas | Tee jõudeolevatest konteineritest CRIU-ga kontrollpunkt |
| `--container-image` | `ghcr.io/rediacc/devcontainer:latest` | Tõmmis, mida kasutatakse, kui ükski silt seda ei sea |
| `--port` | `7112` | Hubi kuulamisport |

## Seotud

- [Hubi konfiguratsioon](/et/docs/hub-configuration): mallid, piirangud, konksud ja režiimid
- [Hubi OAuth](/et/docs/hub-oauth): pakkuja seadistus
- [Hubi tegevus](/et/docs/hub-operations): töölaud, auditilogi ja puhastus
- [Võrgundus](/et/docs/networking)
- [Arenduskeskkonnad, mis käivituvad sekunditega](/et/docs/development-environments)
