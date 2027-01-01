---
title: "Átállási útmutató"
description: "Meglévő projekt átköltöztetése fájljaival, Docker-szolgáltatásaival és adatbázisaival egy titkosított Rediacc-adattárba."
category: "Guides"
tags:
  - migration
  - repositories
subcategory: data-protection
order: 11
language: hu
sourceHash: "4501bb7c04b05623"
---

# Átállási útmutató

Egy meglévő projekt, akár hagyományos kiszolgálón, akár fejlesztői gépen van, hat lépésben költözik titkosított adattárba: hozza létre az adattárat, töltse fel a fájlokat, javítsa a tulajdonjogot, adjon hozzá Rediaccfile-t, igazítsa át a compose-fájlt, és indítsa el a szolgáltatásokat. Előfeltétel a telepített [rdc CLI](/hu/docs/installation) és egy gép, amelyen elvégezte a [gép beállítását](/hu/docs/setup).

Az adattár az alkalmazást és annak adatait tartalmazza. A forráskiszolgáló operációs rendszere nem költözik át.

## Először ellenőrizze az alkalmazást

Az `rdc repo import-check` ott ellenőrzi az alkalmazást, ahol ma fut, és előkészíti az átköltöztetését. Csak olvas: a forráson semmit nem módosít, semmit nem telepít oda, és a kiírt lépések egyikét sem futtatja le.

```bash
rdc machine add old-server --ip 192.0.2.10 --user admin
rdc repo import-check -m old-server --to server-1
```

A forrás olyan Linux-gép, amely elfogadja a konfiguráció SSH-kulcsát. Nem kell hozzá `rdc machine setup`. A `-m` kapcsoló nélkül a parancs azt a számítógépet ellenőrzi, amelyen fut, a `--path <dir>` pedig egy forráskönyvtár-fát ellenőriz.

A jelentés minden alkalmazáshoz egy sorral és az értékelésével kezdődik:

| Értékelés | Jelentése |
|---------|---------|
| ready | Az adattár változtatás nélkül elfogadja a compose-fájlt |
| needs changes | Az adattár a felsorolt módosítások után elfogadja |
| needs a container first | Az alkalmazás konténeren kívül fut, vagy a forrásában nincs Dockerfile |
| cannot be moved as it is | Az adattár elutasít egy beállítást, amelyet az alkalmazás használ, vagy az alkalmazás csak Windowson fut |
| unknown | Valamit nem sikerült kiolvasni, és a jelentés megmondja, mit |

A ready vagy needs changes értékelésű alkalmazás adattárméretet, Rediaccfile-vázlatot és az átköltöztetés parancsait is megkapja sorrendben. A jelentés megnevezi a titkokat, de az értéküket soha nem mutatja. A végén felsorolja, mit nem ellenőrzött. Az `-o json` kapcsolóval ugyanezt a jelentést egy AI-ügynök is olvashatja.

Adatbázist nem szabad fájlonként másolni, miközben ír. A lépések a másolás idejére leállítják az alkalmazást, majd újra elindítják.

Windows rendszerű gép nem vizsgálható meg. A parancs ezt jelzi, és helyette ellenőrzőlistát ír ki. A `--path` kapcsolóval beolvassa egy forráskönyvtár-fa .NET-projektjeit, és megmondja, melyik futhat közülük Linuxon.

## 1. Hozzon létre adattárat

Méretezze a projekthez, a Docker-lemezképekhez és a konténeradatokhoz.

```bash
rdc repo create my-project -m server-1 --size 20G
```

A leállított adattárat az `rdc repo resize`, a futót az `rdc repo expand` paranccsal lehet bővíteni.

## 2. Töltse fel a fájlokat

Csatolja az adattárat a szolgáltatások indítása nélkül, nézze meg az átvitel előnézetét, majd töltse fel.

```bash
rdc repo up my-project --no-start
rdc repo sync upload my-project --local ./my-project --dry-run
rdc repo sync upload my-project --local ./my-project
```

Ha egy későbbi szinkronizálásnak pontosan egyeznie kell a helyi könyvtárral, adja hozzá a `--mirror` kapcsolót, amely törli a helyben nem létező távoli fájlokat. Először futtassa `--dry-run` kapcsolóval. További lehetőségek az [Eszközök](/hu/docs/tools) oldalon olvashatók.

## 3. Javítsa a fájlok tulajdonjogát

A feltöltött fájlok a helyi felhasználó tulajdonjogát viselik. Az adattár fájljainak egy közös tulajdonosa van, így a VS Code, a terminálok és az eszközök mind ugyanazzal a hozzáféréssel rendelkeznek. Ezt a következő parancs állítja be:

```bash
rdc repo admin ownership my-project
```

Ha vannak Docker-konténerek, a parancs felismeri az írható adatkönyvtáraikat, és kihagyja őket, mert az olyan szolgáltatások fájljai, mint a MariaDB vagy a Nextcloud, a szolgáltatás saját felhasználójának tulajdonában vannak.

- Futtassa a feltöltés után.
- Futtassa újra az első `repo up` után, ha az adatkönyvtárakat ki kell zárni. Mielőtt a konténerek lefutottak volna, semmi nincs kizárva, és a konténerek az első indításkor újra létrehozzák az adataikat.
- Az `--uid <uid>` más tulajdonost választ a régi fájlokhoz. Új adattárakhoz tartsa meg az alapértelmezést.

## 4. Adjon hozzá Rediaccfile-t

A projekt gyökerében lévő `Rediaccfile` határozza meg, hogyan indulnak és állnak le a szolgáltatások.

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

Használja a `renet compose --` parancsot, a gépen futó Rediacc-ügynök parancsát, soha ne a `docker compose` vagy a `sudo docker` parancsot. A burkolóparancs adja hozzá a gazdagép hálózatkezelését, a szolgáltatásonkénti címeket és a szolgáltatásfelderítést, amelyekre az adattárak támaszkodnak, a burkoló nélküli `docker compose` parancsot pedig az ellenőrzés elutasítja. A `sudo` ráadásul eldobja a `DOCKER_HOST` változót, így a konténerek a rendszer démonjához kerülnek. Az életciklus részletei a [Szolgáltatások](/hu/docs/services) oldalon olvashatók.

## 5. Igazítsa át a compose-fájlt

Távolítsa el a `ports:` leképezéseket és a `network_mode` beállítást, és a szolgáltatásokat név szerint kapcsolja össze. A részletek és egy előtte-utána példa a [Compose-fájlok átállítása](/hu/docs/migration-compose) oldalon található.

## 6. Indítsa el a szolgáltatásokat

```bash
rdc repo up my-project
rdc machine status server-1 --containers
```

A `repo up` csatolja az adattárat, elindítja a Docker-démonját, és lefuttatja a Rediaccfile-ok `up()` függvényét. Ha azt szeretné, hogy a szolgáltatások a kiszolgáló újraindítása után automatikusan elinduljanak, futtassa az `rdc repo admin autostart enable my-project` parancsot. Ez kulcsot tárol a kiszolgálón, így bárki, akinek root jogosultsága van, csatolhatja az adattárat. Lásd [Automatikus indítás rendszerindításkor](/hu/docs/services-autostart).

## Adatbázisok és függőségek

Adatbázist használó projektnél (például WordPress MariaDB-vel vagy API Redisszel) töltse fel a fájlokat, futtassa a `repo up` parancsot, hogy a konténerek létrehozzák az adatkönyvtáraikat, majd futtassa a tulajdonjog javítását. A már adatokat tartalmazó adatbázist a fájljai másolása előtt állítsa le a forráson, vagy költöztesse át az adatbázis saját exporteszközével (dump). Feltöltéskor hagyja ki a `node_modules` mappát, és a függőségeket az `up()` függvényben telepítse.

## Hibaelhárítás

| Tünet | Megoldás |
|---------|-----|
| Permission denied a feltöltés után | Futtassa az `rdc repo admin ownership my-project` parancsot |
| Egy konténer a tulajdonjog javítása után nem működik | Állítsa le az `rdc repo down` paranccsal, törölje a konténer adatkönyvtárát, és futtassa az `rdc repo up` parancsot; a konténer újra létrehozza |
| Egy konténer nem indul el | Olvassa el az `rdc repo logs my-project -c <container>` kimenetét, és ellenőrizze, hogy a szolgáltatás a `renet compose` paranccsal indult-e |

## Kapcsolódó oldalak

- [Compose-fájlok átállítása](/hu/docs/migration-compose)
- [Szolgáltatások](/hu/docs/services)
- [A Rediacc szabályai](/hu/docs/rules-of-rediacc)
- [Biztonsági mentés és visszaállítás](/hu/docs/backup-restore)
