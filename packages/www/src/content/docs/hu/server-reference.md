---
title: "Kiszolgálóreferencia"
description: "Hol vannak az adattárfájlok, mely háttérszolgáltatások tartják futásban az adattárakat, és a mindennapi feladatok egy Rediacc-kiszolgálón."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3
language: hu
sourceHash: "8a22892414c7dfef"
---

# Kiszolgálóreferencia

Ez az oldal leírja, mit kínál egy Rediacc-kiszolgáló, ha egy feladathoz több kell a mindennapi `rdc` parancsoknál: hol vannak az adattárfájlok, mi tartja futásban az adattárakat, és hogyan végezhetők el a gyakori feladatok. A legtöbb munka munkaállomásról, az `rdc` eszközzel történik. A teljes felépítést lásd: [Architektúra](/hu/docs/architecture), a Rediacc két részét pedig: [A CLI és a kiszolgálón futó ügynök](/hu/docs/cli-and-server-agent).

## Könyvtárszerkezet

A datastore a gép minden adattárát tartalmazza, alapértelmezetten a `/mnt/rediacc` alatt. Az adattár fájljai csak csatolt állapotban olvashatók, és az `rdc term connect my-app` paranccsal megnyitott shell ezen belül indul. Minden szolgáltatásnak saját könyvtára van:

```
{service}/
├── docker-compose.yml
├── Rediaccfile
└── data/
```

A Docker-lemezképek, a kötetek és a konténeradatok szintén az adattárban tárolódnak, ezért vele együtt titkosítva vannak, és vele együtt kerülnek a biztonsági mentésekbe és a forkokba.

## Systemd-szolgáltatások

A Rediacc-ügynök háttérszolgáltatásként fut a gépen, és normál működés közben nem igényel figyelmet. A feladatai:

- Csatolt adattáranként egy elkülönített Docker-démont futtat.
- A fordított proxy útvonalait összhangban tartja a futó konténerekkel.
- Indításkor csatolja az automatikus indítású adattárakat, és néhány percenként újraindítja azokat az automatikus indítású adattárakat, amelyek leálltak.

Az `rdc machine status server-1` megjeleníti őket, az `rdc machine health server-1` pedig jelzi, ha egy szolgáltatás nem fut. Frissítés után az `rdc machine restart-services server-1` állítja át őket az új verzióra. Lásd [Automatikus indítás](/hu/docs/services-autostart).

## Gyakori feladatok

### Parancs futtatása egy konténerben

```bash
rdc repo exec my-app -c {container} -i -- bash
```

### Szolgáltatások újbóli létrehozása konfigurációmódosítás után

Futtassa újra az `rdc repo up` parancsot a munkaállomásról:

```bash
rdc repo up my-app
```

A megváltozott konténerek újra létrejönnek. Az adattár shelljében a `docker-compose.yml` fájlt tartalmazó könyvtárból futtatott `renet compose -- up -d` ugyanezt teszi egyetlen szolgáltatással.

### Melyik démon futtat egy konténert

```bash
rdc machine status server-1
```

A jelentés minden adattárat felsorol a konténereivel. Az `rdc repo status my-app` egyetlen adattárra szűkíti.

### Adattár létrehozása és indítása

1. Hozza létre. Az adattárak alapértelmezetten titkosítottak:

   ```bash
   rdc repo create my-app -m server-1 --size 2G
   ```

2. Adjon az adattárhoz `docker-compose.yml` fájlt és `Rediaccfile`-t.
3. Indítsa el:

   ```bash
   rdc repo up my-app
   ```

## Tippek

- A compose parancsot a `docker-compose.yml` fájlt tartalmazó könyvtárból futtassa.
- Telepítés után soha ne módosítsa egy szolgáltatás címhelyét (slot) a `.rediacc.json` fájlban.
- Időnként futtassa az `rdc machine prune server-1 --dry-run` parancsot a megmaradt erőforrások felderítéséhez.
- Kockázatos módosítások előtt készítsen mentési pillanatképet (`rdc backup snapshot`).
- Ha egy adattár jelszava elvész, az adatai is elvesznek.

## Kapcsolódó oldalak

- [Kiszolgálóreferencia: parancsok](/hu/docs/server-reference-commands)
- [Kiszolgálóreferencia: tárhely](/hu/docs/server-reference-storage)
- [Hálózatkezelés](/hu/docs/networking)
- [Hub](/hu/docs/hub)
