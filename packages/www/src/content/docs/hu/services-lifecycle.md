---
title: "A Rediaccfile életciklusa"
description: "Állapotellenőrzés, javítási osztályok, időkorlátok és leállítási sorrend a Rediaccfile függvényeinél."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.1
language: hu
sourceHash: "34c86df1d8a0ed66"
---

# A Rediaccfile életciklusa

Az `up()` és a `down()` mellett a Rediaccfile az adattár állapotát is jelentheti, és az adattárat javíthatja is. Minden függvénynek van időkorlátja, és a `down()` mindig lehetőséget kap a befejezésre, mielőtt a konténerek leállnak. Az alapokat lásd: [Szolgáltatások](/hu/docs/services).

## Állapot

A `health()` a kilépési kódjával jelenti az adattár saját állapotát: `0` rendben, `1` figyelmeztetés, `2` hiba, `75` még bemelegszik (figyelmeztetés). Az `rdc repo health`, az `rdc machine health` parancsnál és a telepítés állapotkapujánál fut.

- Minden Rediaccfile `health()` függvénye lefut, és a legrosszabb szint számít.
- Az az adattár, amelyben egyetlen Rediaccfile sem definiál `health()` függvényt, azt jelzi, hogy nincs ellenőrzés, soha nem azt, hogy rendben működik.
- Az időtúllépés hibának számít az `rdc repo health` és az `rdc machine health` parancsnál. A telepítés állapotkapuja még bemelegedésnek veszi, és újrapróbálja.

## Javítás

A `repair()` az `rdc repo repair` parancsnál fut, az `rdc machine repair` parancsnál pedig azokon az adattárakon, amelyeknél a `health()` nem rendben állapotot jelez. Csak akkor fut, ha a saját fájljában lévő `health()` nem rendben állapotot jelez, és utána a `health()` újra lefut. A sikertelen vagy időtúllépéses `repair()` hibának számít. A még bemelegedő adattárnál ne avatkozzon be.

A `repair()` megkapja a `REDIACC_HEALTH_LEVEL` (`warning` vagy `error`) és a `REDIACC_HEALTH_OUTPUT` (a `health()` kimenetének vége) változót. Egy megjegyzéssor adja meg, mennyire biztonságos a függvény:

```bash
# rediacc:repair class=auto-safe
# rediacc:repair class=auto-with-backup window=only
```

| Osztály | Ki futtatja |
|---|---|
| `auto-safe` | Az `rdc machine repair` és az `rdc repo repair` magától futtatja |
| `auto-with-backup` | Csak `--with-backup` kapcsolóval fut, sikeres pillanatkép után |
| `operator-only` | Magától soha. Az `rdc repo repair` előbb rákérdez, vagy `--yes` kapcsolót vár, az `rdc machine repair` pedig soha nem futtatja |

A deklaráció nélküli `repair()` `operator-only` osztályú. A `window=only` a futást a gép karbantartási ablakára korlátozza (lásd [Megfigyelés](/hu/docs/monitoring#repair)), hacsak nem adják meg a `--window-override` kapcsolót. Ha több sor is megad osztályt, a legszigorúbb számít.

## Időkorlátok

Az `up()` és a `down()` egyenként 10 percet kap. A Rediaccfile egy megjegyzéssorral növelhet egy korlátot:

```bash
# rediacc:timeout up=20m down=15m backup=120s health=60s repair=10m
```

| Kulcs | Alapértelmezés | Felső határ |
|---|---|---|
| `up` | 10 perc | 60 perc |
| `down` | 10 perc | 15 perc |
| `backup` | 30 másodperc | 300 másodperc |
| `health` | 30 másodperc | 300 másodperc |
| `repair` | 5 perc | 30 perc |

Ez a sor csak növelheti a korlátot, legfeljebb a felső határig, így egy adattár nem rövidítheti le a `down()` idejét annyira, hogy a rendszer kényszerrel leállítsa. Az ismeretlen kulcsokat figyelmeztetéssel figyelmen kívül hagyja. Időtúllépéskor a függvény leállítási kérést kap, majd 10 másodperccel később kényszerrel leáll.

## Leállítási sorrend

Az adattár konténerei nem állnak le, amíg a `down()` be nem fejeződött. Ez érvényes az `rdc repo down --unmount`, a `machine converge`, az adattár Docker-szolgáltatásának újraindítása és a gazdagép leállítása esetén, és a `down()` leállításonként egyszer fut.

- Ha a `down()` olyan műveletnél lépi túl az időkorlátot, amelyhez előbb be kell fejeződnie (például `repo down --unmount`), a konténerek tovább futnak. A `--force` kapcsolóval a művelet ennek ellenére folytatódik.
- Ha a `down()` a gazdagép leállítása vagy a szolgáltatás újraindítása közben lépi túl az időkorlátot, kényszerrel leáll, és a leállítás folytatódik.
- A Docker-démon vagy a gazdagép összeomlásakor, illetve áramszünetkor a `down()` nem fut le.

## Kapcsolódó oldalak

- [Szolgáltatások](/hu/docs/services)
- [Automatikus indítás és helyreállítás](/hu/docs/autostart-recovery)
- [Megfigyelés](/hu/docs/monitoring)
