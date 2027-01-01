---
title: "Hub"
description: "Adjon minden felhasználónak hitelesített, elszigetelt konténerkörnyezetet saját Docker-démonnal, amely igény szerint indul, tétlenség esetén pedig eltávolításra kerül, miközben a munkaterület megmarad."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14
language: hu
sourceHash: "8c1e52ffb2d03e7e"
sourceCommit: "cb59141ddcf8bcec46738b87c27e23d7fe82c037"
---

# Hub

A Hub felhasználónkénti konténeres környezeteket biztosít OAuth2-bejelentkezés mögött. A felhasználók egyetlen URL-t nyitnak meg, hitelesítik magukat bármely OAuth2-szolgáltatóval, és egy személyes konténerbe érkeznek. A konténerek igény szerint indulnak, minden felhasználó elszigetelt Docker-démont kap, a tétlen konténer pedig eltávolításra kerül, miközben a munkaterülete megmarad.

A Hub teljes egészében egy adattár `docker-compose.yml` fájljának egy szolgáltatásán lévő címkékkel konfigurálható. Gazdagépes szolgáltatásként fut, amelyet a gépen a `sudo renet hub install` paranccsal telepíthet; ez a gépen futó Rediacc-ügynök parancsa.

## Hogyan működik

1. A felhasználó megnyitja a `code.example.com` címet, vagy bármely más beállított előtagot.
2. Munkamenet-süti nélkül a Hub az OAuth2-szolgáltatóhoz irányít át.
3. A bejelentkezés után a Hub megkeresi a felhasználó konténerét. Ha nincs ilyen, létrehoz egy dedikált Docker-démont, és elindítja a konténert.
4. A kérések proxyn keresztül ehhez a konténerhez jutnak.
5. A tétlenségi időkorlát után a konténer eltávolításra kerül, a felhasználó démonja pedig leáll, hogy memória szabaduljon fel. A munkaterület és a kezdőkönyvtár megmarad. A következő látogatás új konténert hoz létre. A munkaterületen és a kezdőkönyvtárban lévő fájlok megvannak. A futó programok, a terminálmunkamenetek és a konténerben máshová telepített programok nincsenek meg.

## Hub beállítása

1. Adja hozzá a Hub szolgáltatást az adattár `docker-compose.yml` fájljához. A `rediacc.install_as=systemd` címke gazdagépes szolgáltatásként futtatja, amit a felhasználónkénti démonok megkövetelnek:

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

   Minden útvonalnak saját Traefik routerre van szüksége, amely a Hub portjára, a 7112-esre mutat.

2. Tegye az OAuth2-beállításokat és a `HUB_DOMAIN` változót a `hub/.env` fájlba (lásd: [Hub OAuth](/hu/docs/hub-oauth)). Ugyanitt, a `HUB_ALLOWED_GROUPS` változóban adja meg vesszővel elválasztva azokat a csoportokat is, amelyek tagjai bejelentkezhetnek: enélkül a Hub minden bejelentkezést elutasít.
3. Indítsa el egyszer az adattárat az `rdc repo up` paranccsal. Ezután telepítse a gazdagépes szolgáltatást a gépen, root felhasználóként. A parancsot a compose-fájl mappájában futtassa, mert onnan olvassa be az adattár beállításait:

   ```bash
   cd <folder of docker-compose.yml>
   sudo env DOCKER_SOCKET="$DOCKER_SOCKET" REDIACC_NETWORK_ID="$REDIACC_NETWORK_ID" REDIACC_WORKING_DIR="$REDIACC_WORKING_DIR" renet hub install docker-compose.yml
   ```

   A `sudo env` magával viszi a shellben már meglévő beállításokat, mert a `sudo` önmagában elhagyja őket. Ha hiányzik egy olyan beállítás, amely nélkül a Hub nem tud elindulni, a parancs megnevezi, és semmit sem ír. Ellenkező esetben a Hubot is elindítja.

## Parancsok

| Parancs | Cél |
|---|---|
| `sudo renet hub install <compose-file>` | Létrehozza a gazdagépes szolgáltatást az `install_as=systemd` szolgáltatásokhoz |
| `sudo renet hub uninstall <compose-file>` | Eltávolítja a szolgáltatást. A felhasználói adatgyökerek megmaradnak. |
| `sudo renet hub gc <workspace-dir>` | Eltávolítja az elhagyott felhasználónkénti adatgyökereket (`--max-age`, `--dry-run`) |
| `sudo renet hub status` | Az összes konténer állapota JSON formátumban |
| `sudo renet hub stop <username>` | Egy felhasználó konténerének leállítása |
| `sudo renet hub signout <username>` | Egy felhasználó bejelentkezésének azonnali megszüntetése. Ha a felhasználónév helyett `--all` áll, minden bejelentkezés megszűnik. |

## Indítási kapcsolók

| Kapcsoló | Alapértelmezés | Jelentés |
|---|---|---|
| `--idle-timeout` | `30m` | Az ennél hosszabb ideje tétlen konténerek eltávolítása. A munkaterületük és a kezdőkönyvtáruk megmarad. |
| `--max-containers` | `30` | Az egyidejűleg futó konténerek maximális száma |
| `--checkpoint` | kikapcsolva | Ebben a verzióban nincs hatása: a tétlen konténer eltávolításra kerül, a munkaterülete pedig megmarad |
| `--container-image` | `ghcr.io/rediacc/devcontainer:latest` | A használt lemezkép, ha egyik címke sem ad meg mást |
| `--port` | `7112` | A Hub figyelőportja |

## Kapcsolódó oldalak

- [A Hub konfigurálása](/hu/docs/hub-configuration): sablonok, korlátok, hookok és módok
- [Hub OAuth](/hu/docs/hub-oauth): a szolgáltató beállítása
- [A Hub üzemeltetése](/hu/docs/hub-operations): irányítópult, auditnapló és takarítás
- [Hálózatkezelés](/hu/docs/networking)
- [Fejlesztői környezetek](/hu/docs/development-environments)
