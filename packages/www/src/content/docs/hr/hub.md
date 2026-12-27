---
title: "Hub"
description: "Dajte svakom korisniku autentificirano, izolirano okruženje u spremniku s vlastitim Docker daemonom, koje se pokreće na zahtjev i uklanja kada miruje, dok radni prostor ostaje."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14
language: hr
sourceHash: "8c1e52ffb2d03e7e"
sourceCommit: "9cebff837d5360aba50bc00c0bc44c2db97a84df"
---

# Hub

Hub pruža okruženja u spremnicima za svakog korisnika, iza prijave putem OAuth2. Korisnik otvori jedan URL, prijavi se kod bilo kojeg OAuth2 pružatelja i dospije u svoj osobni spremnik. Spremnici se pokreću na zahtjev, svaki korisnik dobiva izolirani Docker daemon, a neaktivni se spremnik uklanja, dok njegov radni prostor ostaje.

Hub se u cijelosti konfigurira oznakama na jednoj usluzi u datoteci `docker-compose.yml` repozitorija. Radi kao usluga na poslužitelju, a na stroj se instalira pomoću `sudo renet hub install`, naredbe Rediacc agenta na stroju.

## Kako radi

1. Korisnik otvori `code.example.com` ili bilo koji drugi konfigurirani prefiks.
2. Bez kolačića sesije Hub ga preusmjerava na OAuth2 pružatelja.
3. Nakon prijave Hub pronalazi korisnikov spremnik. Ako ga nema, stvara namjenski Docker daemon i pokreće spremnik.
4. Zahtjevi se prosljeđuju tom spremniku.
5. Nakon isteka vremena neaktivnosti spremnik se uklanja, a korisnikov daemon zaustavlja se kako bi se oslobodila memorija. Radni prostor i početna mapa ostaju. Sljedeći posjet stvara novi spremnik. Datoteke u radnom prostoru i u početnoj mapi su ondje. Pokrenuti programi, terminalske sesije i sve što je instalirano drugdje u spremniku više nisu ondje.

## Postavljanje usluge Hub

1. Dodajte uslugu Hub u `docker-compose.yml` repozitorija. Oznaka `rediacc.install_as=systemd` pokreće je kao uslugu na poslužitelju, što daemoni po korisniku zahtijevaju:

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

   Svaka ruta treba vlastiti Traefik usmjerivač koji pokazuje na port usluge Hub, 7112.

2. Upišite OAuth2 postavke i `HUB_DOMAIN` u `hub/.env` (pogledajte [Hub OAuth](/hr/docs/hub-oauth)). Ondje u `HUB_ALLOWED_GROUPS` navedite i grupe čiji se članovi smiju prijaviti, odvojene zarezima: bez toga Hub odbija svaku prijavu.
3. Jednom pokrenite repozitorij naredbom `rdc repo up`. Zatim na stroju, kao root, instalirajte uslugu na poslužitelju. Naredbu pokrenite u mapi compose datoteke jer odande čita postavke repozitorija:

   ```bash
   cd <folder of docker-compose.yml>
   sudo env DOCKER_SOCKET="$DOCKER_SOCKET" REDIACC_NETWORK_ID="$REDIACC_NETWORK_ID" REDIACC_WORKING_DIR="$REDIACC_WORKING_DIR" renet hub install docker-compose.yml
   ```

   `sudo env` prenosi postavke koje ljuska već ima, jer ih sam `sudo` odbacuje. Kad nedostaje postavka bez koje se Hub ne može pokrenuti, naredba je navede i ništa ne zapisuje. U suprotnom ujedno pokreće Hub.

## Naredbe

| Naredba | Namjena |
|---|---|
| `sudo renet hub install <compose-file>` | Stvara uslugu na poslužitelju za usluge s `install_as=systemd` |
| `sudo renet hub uninstall <compose-file>` | Uklanja uslugu. Korisnički direktoriji podataka ostaju. |
| `sudo renet hub gc <workspace-dir>` | Uklanja napuštene direktorije podataka po korisniku (`--max-age`, `--dry-run`) |
| `sudo renet hub status` | Stanje svih spremnika u JSON-u |
| `sudo renet hub stop <username>` | Zaustavlja spremnik jednog korisnika |
| `sudo renet hub signout <username>` | Odmah prekida prijavu jednog korisnika. `--all` umjesto korisničkog imena prekida sve prijave. |

## Zastavice pri pokretanju

| Zastavica | Zadano | Značenje |
|---|---|---|
| `--idle-timeout` | `30m` | Uklanja spremnike neaktivne dulje od toga. Njihov radni prostor i početna mapa ostaju. |
| `--max-containers` | `30` | Najveći broj istodobnih spremnika |
| `--checkpoint` | isključeno | U ovoj verziji nema učinka: neaktivni se spremnik uklanja, a njegov radni prostor ostaje |
| `--container-image` | `ghcr.io/rediacc/devcontainer:latest` | Slika koja se koristi kada je nijedna oznaka ne određuje |
| `--port` | `7112` | Port na kojem Hub sluša |

## Povezano

- [Konfiguracija usluge Hub](/hr/docs/hub-configuration): predlošci, ograničenja, kuke i načini rada
- [Hub OAuth](/hr/docs/hub-oauth): postavljanje pružatelja
- [Rad s uslugom Hub](/hr/docs/hub-operations): nadzorna ploča, revizijski dnevnik i čišćenje
- [Umrežavanje](/hr/docs/networking)
- [Razvojna okruženja](/hr/docs/development-environments)
