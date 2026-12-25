---
title: "Az adattárak erőforráskorlátai"
description: "Korlátozza egy adattár memóriáját, CPU-ját, lemez-I/O-ját és folyamatainak számát, és adjon neki RAM-kötetet."
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: hu
sourceHash: "80b5e823cf4a4121"
---

# Az adattárak erőforráskorlátai

Az adattárnak alapértelmezetten nincs memória-, CPU- vagy I/O-korlátja, ezért egy leterhelt adattár elveheti az erőforrásokat a gazdagéptől és a rajta lévő összes többi adattártól. A korlát az adattár egészére vonatkozik: a konténereire, a Rediaccfile `up()` és `down()` függvényeire és a RAM-kötetére.

## Korlátok beállítása

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| Kapcsoló | Jelentése |
|---|---|
| `--memory-max` | Memóriakorlát (`10G`). A korlát elérésekor a rendszer memóriahiány (OOM) miatt leállítja az adattár egyik konténerét, az adattáron kívül viszont semmit |
| `--memory-high` | A korlát alatti fékezési pont, amely felett a rendszer erőteljesebben szabadít fel memóriát |
| `--cpu-max` | CPU-korlát magokban (`4`, `2.5`) vagy százalékban (`250%`) |
| `--io-max` | Lemezkorlát: az `rbps=`, `wbps=` (bájt másodpercenként), `riops=`, `wiops=` (művelet másodpercenként) tetszőleges részhalmaza |
| `--pids-max` | Folyamatkorlát |
| `--ram-volume` | A RAM-kötet mérete (lásd alább) |
| `--clear-limits` | Eltávolít minden korlátot és a RAM-kötetet |
| `--force` | Engedélyezi az adattár jelenlegi használatánál alacsonyabb memóriakorlátot |

- A `max` érték egyetlen korlátot távolít el, például `--memory-max max` vagy `--io-max wbps=max`.
- A módosítás újraindítás nélkül érvényesül a futó adattáron.
- A korlát elérésekor csak a legnagyobb folyamatot tartalmazó konténer áll le. A többi konténer és az összes többi adattár tovább fut.
- Az `rdc machine status` mutatja a memóriahasználatot a korláthoz képest, az OOM-leállításokat és a RAM-kötetet, és megnevezi a memóriakorlát nélküli adattárakat.

## Ki módosíthatja a korlátokat

Az adattár konténerei, Rediaccfile-ja és terminálmunkamenetei nem olvashatják és nem módosíthatják a saját korlátait. Annak az AI-ügynöknek, amely egy grand (éles) adattár korlátait módosítja, `REDIACC_ALLOW_GRAND_REPO` szükséges, ugyanúgy, mint útvonal-engedélynél. A forkhoz semmi nem kell.

A fork örökli a szülője korlátait és RAM-kötetét, így egy korlátozott adattár forkja soha nem fut korlát nélkül.

## RAM-kötet

A `--ram-volume 8G` RAM-lemezt ad az adattárnak a csatolási pontján belüli `.ram` alatt. A konténerek a benne lévő útvonalakat bármely adattárútvonalhoz hasonlóan köthetik be, például `./.ram/data:/var/lib/data`.

A lapjai beleszámítanak a memóriakorlátba, ezért a korlátnak legalább 1 GB-tal a kötet mérete felett kell maradnia. A `--memory-max 10G --ram-volume 8G` beállítást a rendszer elfogadja, a `--memory-max 8G --ram-volume 8G` beállítást elutasítja.

| Esemény | Mi vész el |
|---|---|
| `repo down --unmount`, tervezett újraindítás | Amit a `down()` nem ment el |
| Összeomlás, áramszünet, nem tervezett újraindítás | Minden a legutóbbi `down()` óta |
| Biztonsági mentés vagy fork | A kötet nem része a lemezképnek. A fork `up()` függvénye a szülő legutóbbi mentéséből állít vissza |

Amíg a kötet csatolva van, az `up()` és a `down()` megkapja a `REDIACC_RAM_DIR` változót. A minta: az `up()` függvényben csak akkor állítsa vissza az elmentett adatokat a `$REDIACC_RAM_DIR` alá, ha a `$REDIACC_RAM_DIR/.restored` hiányzik, majd hozza létre ezt a jelölőt. A `down()` függvényben állítsa le a szolgáltatásokat, majd másolja ki az adatokat az adattár egy mentési könyvtárába.

## A fork kimenő forgalma

Az `--egress <policy>` adja meg, mit érhet el a fork a hálózaton: `none`, `registry`, `open` vagy vesszővel elválasztott gazdagéplista. Az `--egress-shells bound|exempt` határozza meg, hogy a terminál- és VS Code-shellek követik-e ezt az irányelvet.

## Kapcsolódó oldalak

- [Adattárak](/hu/docs/repositories)
- [Tárhely és méretezés](/hu/docs/repositories-storage)
- [Szolgáltatások](/hu/docs/services)
