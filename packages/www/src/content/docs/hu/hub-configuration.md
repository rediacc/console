---
title: "A Hub konfigurálása"
description: "Hub-környezetek beállítása címkékkel: útvonalak, konténersablonok, felhasználónkénti Docker, korlátok, hookok, tétlenségi időkorlát és ideiglenes mód."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: hu
sourceHash: "612072087601eda5"
sourceCommit: "cb59141ddcf8bcec46738b87c27e23d7fe82c037"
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

A `rediacc.hub.docker=per-user` beállítással minden felhasználó saját `dockerd` démont kap, amely a konténerében `/var/run/docker.sock` néven érhető el. A felhasználók privilegizált konténerek és Docker-in-Docker nélkül futtathatják a `docker build` és `docker run` parancsot, és nem látják más felhasználók konténereit vagy lemezképeit. Az adatgyökér a munkamenetek között megmarad, ezért a gyorsítótárazott lemezképek a tétlenségi időkorlát után is megvannak.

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
| `rediacc.hub.hook.on_create` | Egy konténer létrehozása után, a tétlenségi időkorlát után is |
| `rediacc.hub.hook.checkpoint.pre_dump` | Ebben a verzióban nem hívódik meg |
| `rediacc.hub.hook.checkpoint.post_restore` | Ebben a verzióban nem hívódik meg |

## Tétlenségi időkorlát

Ha egy konténer az `--idle-timeout` értéknél hosszabb ideig tétlen, a Hub eltávolítja, és leállítja a felhasználó démonát. A munkaterület és a kezdőkönyvtár megmarad, kivéve ideiglenes módban. A következő látogatás új konténert hoz létre. A munkaterületen és a kezdőkönyvtárban lévő fájlok megvannak. A futó programok, a terminálmunkamenetek és a konténerben máshová telepített programok nincsenek meg. Az `--idle-timeout=0` korlátlan ideig futva tartja a konténereket.

A `--checkpoint` kapcsolónak és a `rediacc.hub.checkpoint` címkének ebben a verzióban nincs hatása.

## Ideiglenes mód

A `rediacc.hub.mode=ephemeral` minden új konténerrel tiszta környezetet ad, bemutatókhoz, oktatáshoz vagy CI-hez. A munkaterület RAM-ban van, nincs tartós kezdőkönyvtár, és a konténerrel együtt minden fájl elvész. Az alapértelmezett `persistent` mód megtartja a munkaterületet és a kezdőkönyvtárat.

## Kapcsolódó oldalak

- [Hub](/hu/docs/hub)
- [Hub OAuth](/hu/docs/hub-oauth)
- [Hub üzemeltetése](/hu/docs/hub-operations)
