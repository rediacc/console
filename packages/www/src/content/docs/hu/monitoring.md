---
title: "Megfigyelés"
description: "Ellenőrizze a gép és az adattárak állapotát, a konténereket, a szolgáltatásokat és a tárhelyet, és futtasson diagnosztikát a CLI-ből."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9
language: hu
sourceHash: "3f198cf606092ff9"
---

# Megfigyelés

A CLI jelentést ad egy gép, az adattárai, konténerei és szolgáltatásai, valamint a helyi környezet állapotáról. Minden ellenőrzés csak olvas, és kilépési kódot ad vissza, így ugyanazok a parancsok kézzel és CI-ben is használhatók.

## A gép állapota

```bash
rdc machine health server-1
```

A jelentés a rendszer-erőforrásokat, a konténereket, a systemd szolgáltatásokat, a lemez állapotát, az adattárak csatolását és felhasználását, a mentéseket, a licenceket, az elavult Rediacc-ügynökfolyamatokat, az adattárak állapotát és a proxy tanúsítványait fedi le. Minden észrevételnek van kódja, súlyossága (`info`, `warning`, `error` vagy `critical`), tárgya és részlete. A biztonságosan javítható észrevételekhez `fix` is tartozik.

| Kilépési kód | Jelentés |
|---|---|
| `0` | Nincs észrevétel |
| `1` | Figyelmeztetés |
| `2` | Hiba |
| `3` | Kritikus: hibásodó lemez, vagy újraindítási hurokban lévő konténer vagy szolgáltatás |

A teljes jelentéshez, a `findings` mezővel és adattáranként egy `repo_health` bejegyzéssel, adja hozzá az `--output json` kapcsolót.

A 21 napon belül lejáró tanúsítványok `cert.expiry.near` észrevételt váltanak ki (figyelmeztetés, 7 napon belül hiba). A proxy 30 nappal előre megújít, ezért a riasztás azt jelenti, hogy a megújítás napok óta sikertelen. Az `acme.challenge.cname-shared` az olyan DNS-rekordokat jelzi, amelyek miatt a megújítások ütköznek. Mindkettőt a [javítás](/hu/docs/monitoring-repair) oldja meg.

## Az adattár állapota

A Rediaccfile meghatározhat egy `health()` függvényt: a `0` kilépési kód rendben, az `1` figyelmeztetés, a `2` hiba ([Szolgáltatások](/hu/docs/services)).

```bash
rdc repo health my-app@server-1
```

Ha egy adattárnak nincs `health()` ellenőrzése, a parancs a **no check** üzenetet írja ki, és `0` kóddal lép ki; az ilyen adattár soha nem jelenik meg rendben működőként. Hibának számít, ha az ellenőrzés túllépi az időkorlátot, kényszerrel leáll, vagy nem éri el a gépet. Az `rdc machine health` minden csatolt adattár ellenőrzését lefuttatja, és a legrosszabb szintet beleépíti a saját kilépési kódjába.

## Konténerek, szolgáltatások és adattárak

Az `rdc machine status` nézetenként egy kapcsolót fogad el. Minden nézet elfogadja az `--output json` kapcsolót.

| Parancs | Megjeleníti |
|---|---|
| `rdc machine status server-1` | Gazdagép, memória, lemez, datastore és áttekintés adattáranként |
| `rdc machine status server-1 --containers` | Konténerek állapota, állapotellenőrzése, CPU- és memóriahasználata és a tulajdonos adattár |
| `rdc machine status server-1 --services` | systemd egységek, állapot és újraindítások száma |
| `rdc machine status server-1 --repositories` | Méret, csatolási állapot, Docker-démon, konténerek és lemezhasználat |

A `--health-check` aktív konténerellenőrzést ad hozzá. A `--stability-check` a hibás egységeket és a 3-nál többször újraindított egységeket jelöli meg. A `--search <text>` név vagy csatolási útvonal alapján szűri az adattárakat.

## A tárhely állapota

Az `rdc machine status server-1 --storage-health` a kvótát, a lefoglalást, az egyedi és a megosztott adatot, valamint adattáranként a visszanyerhető helyet mutatja, a készlet összegzésével együtt. Lásd: [Tárhely állapota és scrub](/hu/docs/monitoring-storage).

## Javítás

Az `rdc machine repair` alkalmazza az észrevételek biztonságos javításait, és újra ellenőriz. Az osztályokról, a karbantartási időablakokról, az adattár javításáról és az ACME horgonyról a [Javítás](/hu/docs/monitoring-repair) oldalon olvashat.

## Diagnosztika

```bash
rdc doctor
```

Az `rdc doctor` ellenőrzi a CLI-t, a Node.js-t, a Rediacc-ügynököt, a Dockert, az aktív konfigurációt, az SSH-kulcsot és a helyi virtuálisgép-támogatást. Minden ellenőrzés eredménye OK, Warning (figyelmeztetés) vagy Error (hiba), a kilépési kód pedig ennek megfelelően `0`, `1` vagy `2`. Ha bármi nem működik, először ezt futtassa.

## A szolgáltatások készenléte telepítés közben

A `repo up` során a Docker által rendben működőnek jelentett szolgáltatásokban a rendszer azonnal megbízik. A többi HTTP-szolgáltatást legfeljebb 15 másodpercig vizsgálja TCP-n. A lassan induló szolgáltatásokhoz adott [Docker állapotellenőrzés](https://docs.docker.com/reference/dockerfile/#healthcheck) egyértelmű készenléti jelzést ad a telepítéseknek.

## Kapcsolódó oldalak

- [Megfigyelés: javítás](/hu/docs/monitoring-repair)
- [Megfigyelés: tárhely állapota és scrub](/hu/docs/monitoring-storage)
- [Hibaelhárítás](/hu/docs/troubleshooting)
- [Szolgáltatások](/hu/docs/services)
- [SIEM-integráció](/hu/docs/siem-integration)
