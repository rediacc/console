---
title: "Gép beállítása"
description: "Hozzon létre konfigurációt, regisztráljon egy kiszolgálót, és készítse elő titkosított adattárakhoz."
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3
language: hu
sourceHash: "af09c2e52c2868a8"
---

# Gép beállítása

A gép olyan kiszolgáló, amely adattárakat futtat. A beállítása három parancsból áll: konfiguráció létrehozása, a kiszolgáló regisztrálása és az előkészítése. A nyilvános forgalom, a tárhelyhátterek és a felhőbeli létrehozás nem kötelező, ezekről külön oldalak szólnak.

## Konfiguráció létrehozása

A konfiguráció egy névvel ellátott fájl, amely az SSH-beállításokat, a gépeket és az adattár-hozzárendeléseket tartalmazza. A `~/.config/rediacc/<name>.json` fájlban tárolódik; az alapértelmezett konfiguráció a `rediacc.json`, amely az első használatkor automatikusan létrejön.

```bash
rdc config init my-infra --ssh-key ~/.ssh/id_ed25519
```

A kulcs későbbi cseréjéhez futtassa az `rdc config ssh set --key <path>` parancsot.

## Gép hozzáadása

```bash
rdc machine add server-1 --ip 203.0.113.50 --user deploy
```

| Kapcsoló | Leírás |
|--------|-------------|
| `--ip <address>` | A kiszolgáló IP-címe vagy gazdagépneve |
| `--user <username>` | SSH-felhasználó, akinek `sudo` jogosultság kell |
| `--port <port>` | SSH-port, alapértelmezés szerint `22` |

A parancs lekéri a kiszolgáló SSH-gazdagépkulcsait. A kiszolgáló újratelepítése után frissítse őket az `rdc machine scan-keys server-1` paranccsal. A regisztrált gépeket az `rdc machine list` sorolja fel.

## A gép előkészítése

```bash
rdc machine setup server-1
```

A parancs telepíti a megfelelő Rediacc-ügynököt, a Dockert, a containerdet és a lemeztitkosítási eszközöket, létrehozza a `rediacc` rendszerfelhasználót, és előkészíti a titkosított adattárakat tartalmazó datastore-t. Újra is futtatható.

| Kapcsoló | Leírás |
|--------|-------------|
| `--datastore-path <path>` | A datastore könyvtára a kiszolgálón, alapértelmezés szerint `/mnt/rediacc` |
| `--datastore-size <size>` | A lefoglalandó lemezrész, alapértelmezés szerint `95%`; elfogadja az `50G` vagy `1T` alakot is |
| `--offline` | Elszigetelt hálózatban végzett beállítás: nincs csomagkezelő-hívás, ezért a Dockernek és eszközeinek már telepítve kell lenniük |
| `--no-converge` | Kihagyja a régebbi futtatókörnyezet-elrendezést használó adattár-démonok újraindítását |
| `--debug` | Részletes kimenet |

A datastore háttereit és átméretezését lásd: [Datastore-ok](/hu/docs/setup-datastore).

## A kapcsolat ellenőrzése

```bash
rdc term connect server-1 -c "hostname"
rdc doctor
```

Az első parancs egy parancsot futtat SSH-n keresztül. Az `rdc doctor` ellenőrzi a helyi eszközkészletet, az SSH-kulcsot és a konfigurációt. A hibák magyarázata a [Hibaelhárítás](/hu/docs/troubleshooting) oldalon található.

## Infrastruktúra-konfiguráció

A nyilvános forgalmat kiszolgáló gépnek alapdomainre, nyilvános címekre és TLS-kapcsolattartóra van szüksége. Ezeket az `rdc machine infra set` paranccsal adhatja meg, és az `rdc machine infra push` paranccsal küldheti fel. A kapcsolókat és a DNS működését a [Nyilvános forgalom beállítása](/hu/docs/setup-infrastructure) oldal írja le.

## Több konfiguráció

Tartson környezetenként egy konfigurációt, és bármely parancsnál a `--config` kapcsolóval válassza ki:

```bash
rdc config init production --ssh-key ~/.ssh/id_prod
rdc config init staging --ssh-key ~/.ssh/id_staging
rdc repo list -m server-1 --config production
rdc config list
rdc config show
```

Az `rdc config current` kiírja az aktív konfigurációt. A `REDIACC_CONFIG` környezeti változó egy teljes shellre kiválaszt egyet.

## Kapcsolódó oldalak

- [Datastore-ok](/hu/docs/setup-datastore) a helyi és a Ceph-tárhelyhez
- [Nyilvános forgalom beállítása](/hu/docs/setup-infrastructure) a domainekhez, a TLS-hez és a DNS-hez
- [Felhős kiszolgálók létrehozása](/hu/docs/setup-cloud-provisioning), ha szolgáltatónál hozna létre kiszolgálókat
- [Követelmények](/hu/docs/requirements) a támogatott kiszolgáló-operációsrendszerekhez
- [Adattárak](/hu/docs/repositories) a következő lépéshez
