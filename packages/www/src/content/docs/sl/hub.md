---
title: "Hub"
description: "Vsakemu uporabniku dajte izolirano okolje v vsebniku s prijavo in lastnim demonom Docker, ki se zažene na zahtevo in se ob nedejavnosti odstrani, delovni prostor pa ostane."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14
language: sl
sourceHash: "8c1e52ffb2d03e7e"
sourceCommit: "cb59141ddcf8bcec46738b87c27e23d7fe82c037"
---

# Hub

Hub vsakemu uporabniku zagotavlja lastno okolje v vsebniku, dostopno po prijavi OAuth2. Uporabniki odprejo en naslov URL, se prijavijo pri katerem koli ponudniku OAuth2 in pristanejo v osebnem vsebniku. Vsebniki se zaženejo na zahtevo, vsak uporabnik dobi izoliran demon Docker, nedejaven vsebnik pa se odstrani, njegov delovni prostor pa ostane.

Hub v celoti nastavite z oznakami na eni storitvi v datoteki `docker-compose.yml` repozitorija. Teče kot storitev na gostitelju, ki jo na stroj namestite s `sudo renet hub install`, ukazom agenta Rediacc na stroju.

## Kako deluje

1. Uporabnik odpre `code.example.com` ali katero koli drugo nastavljeno predpono.
2. Brez sejnega piškotka ga Hub preusmeri k ponudniku OAuth2.
3. Po prijavi Hub poišče uporabnikov vsebnik. Če ga ni, ustvari namenski demon Docker in zažene vsebnik.
4. Zahteve se posredujejo temu vsebniku.
5. Po izteku časa nedejavnosti se vsebnik odstrani, uporabnikov demon pa se ustavi in sprosti pomnilnik. Delovni prostor in domača mapa ostaneta. Ob naslednjem obisku se ustvari nov vsebnik. Datoteke v delovnem prostoru in domači mapi so tam. Zagnanih programov, terminalskih sej in vsega, kar je bilo nameščeno drugje v vsebniku, pa ni več.

## Postavitev Hub

1. V datoteko `docker-compose.yml` repozitorija dodajte storitev Hub. Oznaka `rediacc.install_as=systemd` jo zažene kot storitev gostitelja, kar demoni posameznih uporabnikov zahtevajo:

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

   Vsaka pot potrebuje lasten usmerjevalnik Traefik, ki kaže na vrata Hub, 7112.

2. Nastavitve OAuth2 in `HUB_DOMAIN` vpišite v `hub/.env` (glejte [Hub OAuth](/sl/docs/hub-oauth)). Tam v `HUB_ALLOWED_GROUPS` navedite tudi skupine, katerih člani se smejo prijaviti, ločene z vejicami: brez tega Hub zavrne vsako prijavo.
3. Repozitorij enkrat zaženite z `rdc repo up`. Nato na stroju kot root namestite storitev na gostitelju. Ukaz zaženite v mapi z datoteko compose, ker od tam prebere nastavitve repozitorija:

   ```bash
   cd <folder of docker-compose.yml>
   sudo env DOCKER_SOCKET="$DOCKER_SOCKET" REDIACC_NETWORK_ID="$REDIACC_NETWORK_ID" REDIACC_WORKING_DIR="$REDIACC_WORKING_DIR" renet hub install docker-compose.yml
   ```

   `sudo env` prenese nastavitve, ki jih lupina že ima, ker jih sam `sudo` zavrže. Kadar manjka nastavitev, brez katere se Hub ne more zagnati, jo ukaz navede in ne zapiše ničesar. Sicer Hub tudi zažene.

## Ukazi

| Ukaz | Namen |
|---|---|
| `sudo renet hub install <compose-file>` | Ustvari storitev gostitelja za storitve `install_as=systemd` |
| `sudo renet hub uninstall <compose-file>` | Odstrani storitev. Podatkovni koreni uporabnikov ostanejo. |
| `sudo renet hub gc <workspace-dir>` | Odstrani zapuščene podatkovne korene uporabnikov (`--max-age`, `--dry-run`) |
| `sudo renet hub status` | Stanje vseh vsebnikov v JSON |
| `sudo renet hub stop <username>` | Ustavi vsebnik enega uporabnika |
| `sudo renet hub signout <username>` | Takoj konča prijavo enega uporabnika. `--all` namesto uporabniškega imena konča vse prijave. |

## Zastavice ob zagonu

| Zastavica | Privzeto | Pomen |
|---|---|---|
| `--idle-timeout` | `30m` | Vsebnike, nedejavne dlje od tega, odstrani. Njihov delovni prostor in domača mapa ostaneta. |
| `--max-containers` | `30` | Največje število sočasnih vsebnikov |
| `--checkpoint` | izklopljeno | V tej različici nima učinka: nedejaven vsebnik se odstrani, njegov delovni prostor pa ostane |
| `--container-image` | `ghcr.io/rediacc/devcontainer:latest` | Slika, ki se uporabi, če je ne določa nobena oznaka |
| `--port` | `7112` | Vrata, na katerih posluša Hub |

## Povezane strani

- [Konfiguracija Hub](/sl/docs/hub-configuration): predloge, omejitve, kljuke in načini
- [Hub OAuth](/sl/docs/hub-oauth): nastavitev ponudnika
- [Upravljanje Hub](/sl/docs/hub-operations): nadzorna plošča, revizijski dnevnik in čiščenje
- [Omrežje](/sl/docs/networking)
- [Razvojna okolja](/sl/docs/development-environments)
