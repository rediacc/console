---
title: "A Hub konfigurálása"
description: "Hub-környezetek beállítása címkékkel: útvonalak, konténersablonok, felhasználónkénti Docker, korlátok, hookok, ellenőrzőpontok és ideiglenes mód."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: hu
sourceHash: "9f048aa92252b14f"
---

# A Hub konfigurálása

A Hub működése teljes egészében a Hub szolgáltatás címkéivel állítható be. A titkok helye a `hub/.env` fájl, soha ne tegye őket címkékbe. A telepítésről lásd: [Hub](/hu/docs/hub).

## Útvonalak

A `rediacc.hub.route.<prefix>=<port>` a `<prefix>.<domain>` címet a felhasználó konténerének egy portjára képezi le.

```yaml
labels:
  - "rediacc.hub.route.code=8080"      # code.example.com -> :8080
  - "rediacc.hub.route.term=7681"      # term.example.com -> :7681
```

Minden előtaghoz szükség van egy Traefik-útválasztóra is, amely a Hub portjára mutat.

## Konténersablon

| Címke | Jelentés | Alapérték |
|---|---|---|
| `rediacc.hub.image` | Konténer-lemezkép | `--container-image` kapcsoló |
| `rediacc.hub.command` | Indítóparancs, `bash -c` kompatibilis | nincs |
| `rediacc.hub.user` | Konténerfelhasználó, lehetőleg nem root | `vscode` |
| `rediacc.hub.workspace` | A munkaterület csatolási pontja | `/workspace` |
| `rediacc.hub.shm_size` | Megosztott memória bájtban | 1 GB |
| `rediacc.hub.docker` | A `per-user` minden felhasználónak saját Docker-démont ad | nincs |

A parancsban a konténer saját címére a `__SERVICE_IP__` (vagy a `${SERVICE_IP}`) használható. A `__` forma megakadályozza, hogy a compose idő előtt behelyettesítse.

## Felhasználónkénti Docker

A `rediacc.hub.docker=per-user` beállítással minden felhasználó saját `dockerd` démont kap, amely a konténerében `/var/run/docker.sock` néven érhető el. A felhasználók privilegizált konténerek és Docker-in-Docker nélkül futtathatják a `docker build` és `docker run` parancsot, és nem látják más felhasználók konténereit vagy lemezképeit. Az adatgyökér a munkamenetek között megmarad, ezért a gyorsítótárazott lemezképek túlélik a tétlenség miatti ellenőrzőpontokat.

## Korlátok

| Címke | Példa | Mire vonatkozik |
|---|---|---|
| `rediacc.hub.limits.cpu` | `200%` (2 mag) | A konténer és a felhasználó démona |
| `rediacc.hub.limits.memory` | `8G` | A konténer és a felhasználó démona |

## Több sablon

A felhasználók bejelentkezéskor a `https://code.example.com/_hub/login?template=python` címmel választhatnak sablont. Ha egy későbbi bejelentkezéskor másik sablont választanak, a konténer újraépül. A sablonok a `rediacc.hub.templates.<name>.<field>` címkékkel adhatók meg, ahol a mezők: `image`, `command` és `user`. Az alapértelmezettet a `rediacc.hub.template` nevezi meg.

```yaml
labels:
  - "rediacc.hub.template=lite"
  - "rediacc.hub.templates.lite.image=ghcr.io/org/devcontainer:lite"
  - "rediacc.hub.templates.lite.command=exec openvscode-server --host __SERVICE_IP__ --port 8080"
  - "rediacc.hub.templates.python.image=python:3.12-slim"
  - "rediacc.hub.templates.python.command=pip install jupyterlab && exec jupyter lab --ip=__SERVICE_IP__ --port=8888"
```

A lapos `rediacc.hub.image` és `rediacc.hub.command` címke az implicit alapértelmezett sablont határozza meg.

## Életciklus-hookok

A hookok a konténerben, a konténerfelhasználó nevében futnak.

| Címke | Mikor fut |
|---|---|
| `rediacc.hub.hook.on_create` | A konténer első létrehozása után |
| `rediacc.hub.hook.checkpoint.pre_dump` | Ellenőrzőpont előtt, az ellenőrzőpontba nem menthető folyamatok leállítására (X-kiszolgáló, dbus) |
| `rediacc.hub.hook.checkpoint.post_restore` | Visszaállítás után, azok újraindítására |

## Ellenőrzőpont és tétlenségi időkorlát

Indítsa a Hubot a `--checkpoint` kapcsolóval és nem nulla `--idle-timeout` értékkel. Ekkor a tétlen konténerekről ellenőrzőpont készül, és a felhasználó démona leáll. A következő bejelentkezés másodpercek alatt visszaállítja a megnyitott fájlokat, folyamatokat és terminálmunkameneteket. Ha egy felhasználónál háromszor egymás után sikertelen az ellenőrzőpont, a Hub inkább leállítja és újra létrehozza az adott felhasználó konténerét. Az `--idle-timeout=0` korlátlan ideig futva tartja a konténereket.

## Ideiglenes mód

A `rediacc.hub.mode=ephemeral` minden bejelentkezéskor tiszta környezetet ad, bemutatókhoz, oktatáshoz vagy CI-hez. A munkaterület RAM-ban van, és a konténer leállításkor törlődik. Az alapértelmezett `persistent` mód megtartja a munkaterületet.

## Kapcsolódó oldalak

- [Hub](/hu/docs/hub)
- [Hub OAuth](/hu/docs/hub-oauth)
- [Hub üzemeltetése](/hu/docs/hub-operations)
