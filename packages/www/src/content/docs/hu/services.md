---
title: Szolgáltatások
description: >-
  Konténerizált szolgáltatások telepítése és kezelése Rediaccfile
  segítségével: indítás, leállítás, tömeges műveletek és a compose-szabályok,
  amelyeket minden szolgáltatás követ.
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5
language: hu
sourceHash: "01421373905c026d"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Szolgáltatások

A szolgáltatások az adattár által futtatott konténerek. Az adattárban lévő **Rediaccfile**, egy Bash-szkript határozza meg, hogyan indulnak és állnak le, a `renet compose`, a gépen futó Rediacc-ügynök parancsa pedig az adattár saját Docker-démonján futtatja őket.

## A Rediaccfile

A Rediaccfile neve `Rediaccfile` vagy `rediaccfile`, és az adattár gyökerében vagy egy első szintű alkönyvtárban található. A rejtett könyvtárak kimaradnak. A rendszer a fájlt a futó shellbe olvassa be (source), így a függvényei egy shellen osztoznak, és látják az exportált környezetet.

| Függvény | Mikor fut | Hiba esetén |
|---|---|---|
| `up()` | Az adattár indulásakor | A gyökérben történő hiba mindent leállít. Az alkönyvtárban történő hiba bekerül a naplóba, a többi folytatódik |
| `down()` | Az adattár leállásakor | A lehetőségek szerint: minden Rediaccfile-t megpróbál |
| `health()` | Állapotellenőrzéskor | Kilépési kód: `0` rendben, `1` figyelmeztetés, `2` hiba, `75` még bemelegszik |
| `repair()` | `rdc repo repair` | Kijavítja, amit a saját `health()` függvénye jelzett |

Minden függvény opcionális. Egy minimális fájl:

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

A `docker compose` helyett a `renet compose --` parancsot használja: ez alkalmazza a gazdagép-hálózatot, IP-címeket oszt ki, és hozzáadja a proxy számára szükséges címkéket, a sima `docker compose` parancsot pedig a rendszer elutasítja. Ne használjon `sudo docker` parancsot: a `sudo` eldobja a `DOCKER_HOST` változót, és a Rediacc blokkolja.

### Sorrend és elrendezés

Az `up` először a gyökeret futtatja, majd az alkönyvtárakat A-tól Z-ig. A `down` az alkönyvtárakat Z-től A-ig futtatja, majd a gyökeret. A független szolgáltatáscsoportok mindegyike saját alkönyvtárat kap saját Rediaccfile-lal és compose-fájllal.

### Környezet

| Változó | Leírás |
|---|---|
| `REDIACC_WORKING_DIR` | Az adattár csatolási útvonala |
| `REDIACC_REPOSITORY` | Az adattár GUID-ja |
| `REDIACC_NETWORK_ID` | Az adattár elkülönített környezetének azonosítója |
| `DOCKER_HOST` | Az adattár saját Docker-démonja |
| `{SERVICE}_IP` | Az egyes szolgáltatások címe, például `POSTGRES_IP` |

Az állapotellenőrzés, a javítás, az időkorlátok és a leállítási viselkedés a [Rediaccfile életciklusa](/hu/docs/services-lifecycle) oldalon található.

## Indítás és leállítás

```bash
rdc repo up my-app
rdc repo down my-app
```

A `repo up` szükség esetén csatolja az adattárat, elindítja a Docker-démonját, a compose-fájlokból létrehozza a szolgáltatástérképet, és minden Rediaccfile-ban lefuttatja az `up()` függvényt. A kimenet ezután felsorolja az egyes szolgáltatások proxyútvonalait, az egyéni domainek pedig elsődleges URL-ként jelennek meg.

| Kapcsoló | Mire vonatkozik | Leírás |
|---|---|---|
| `--no-start` | `up` | Csatolás és előkészítés az `up()` futtatása nélkül |
| `--no-wait` | `up` | Visszatérés, amint a konténerek elindulnak. Az állapotellenőrzések a háttérben fejeződnek be |
| `--unmount` | `down` | A Docker-démon leállítása és az adattár leválasztása is |
| `--skip-router-restart` | mindkettő | A proxyútvonalak nem frissülnek |

Az `up()` után a rendszer minden HTTP-szolgáltatást vizsgál, amíg az nem fogad kapcsolatokat, így az első kérés nem ütközik proxy 502-es hibába. A vizsgálat 15 másodperc után feladja, a `--no-wait` pedig kihagyja.

## Tömeges műveletek

```bash
rdc repo up --all -m server-1
rdc repo down --all -m server-1
```

A `down --all` a forkokat is leállítja. Az `up --all` a forkokat csak az `--include-forks` kapcsolóval indítja el, és minden kihagyott forkot megnevez az azt elindító paranccsal együtt.

| Kapcsoló | Leírás |
|---|---|
| `--include-forks` | Csak `up` esetén: a forkokat is elindítja |
| `--dry-run` | Megmutatja, mi történne |
| `--parallel` | Csak `up` esetén: a műveletek párhuzamos futtatása |
| `--concurrency <n>` | Csak `up` esetén: az egyidejű műveletek maximális száma (alapérték: 3) |

## Titkok a compose-ban

A valódi hitelesítő adatokat ne tartsa az adattár compose- és `.env` fájljaiban, mert a forkok öröklik őket. Az [adattár titkai](/hu/docs/repositories-secrets) telepítéskor illesztődnek be, és nem másolódnak át a forkokba.

## Kapcsolódó oldalak

- [A Rediaccfile életciklusa](/hu/docs/services-lifecycle): állapot, javítás, időkorlátok
- [Jogosultságok és capabilityk](/hu/docs/services-privileges)
- [Szolgáltatások hálózata](/hu/docs/services-networking)
- [Automatikus indítás rendszerindításkor](/hu/docs/services-autostart)
- [Hálózatkezelés](/hu/docs/networking) és [A CLI és a kiszolgálón futó ügynök](/hu/docs/cli-and-server-agent)
