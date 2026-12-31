---
title: "Adattár átköltöztetése"
description: "Költöztessen át egy adattárat másik gépre rövid leállással, és takarítsa el a sikertelen műveletek után maradt elemeket."
category: "Guides"
tags:
  - repositories
  - operations
subcategory: workloads
order: 4.4
language: hu
sourceHash: "9445679630ce338f"
sourceCommit: "066bfd20c3710a2d70a311a0d2b8753c08c25ea8"
---

# Adattár átköltöztetése

Az `rdc repo migrate` egy adattárat költöztet át egyik gépről a másikra. Az első másolat az alkalmazás futása közben készül. Ezután az alkalmazás leáll, átkerülnek az első másolat óta történt változások, majd az alkalmazás elindul az új gépen. A leállás az alkalmazás lekapcsolása, ez az utolsó másolat és az indulás az új gépen együtt, ami általában néhány másodperctől néhány percig tart.

```bash
rdc repo migrate my-app@server-1 --to server-2
```

## Hogyan zajlik az átköltöztetés

1. **Előmásolás.** Az adatok átvitele közben az adattár tovább fut a forráson.
2. **Átállás.** Az adattár leáll a forráson, egy végső menet szinkronizálja a maradék változásokat, majd az adattár elindul a célon.
3. **Átirányítás.** Az útválasztás az új gépre mutat, és a DNS frissül, hacsak nem adta meg a `--skip-dns` kapcsolót.

Az alkalmazás a forkjaival együtt költözik. Először mindegyikről másolat készül, miközben futnak. Ezután mindegyik külön leáll, átköltözik és elindul, elsőként az alkalmazás. Ha a lemez titkosított, és a konfigurációban nincs hozzá jelszó, a rendszer még bármi másolása előtt bekéri a jelszót.

Mindkét gépen a Rediacc olyan verziója szükséges, amely ismeri ezt a költöztetést. Ha valamelyiken régebbi verzió van, semmi sem másolódik, és a parancs megnevezi a frissítendő gépet: `rdc machine setup <machine>`.

## A régi lemez

A régi gép minden alkalmazás lemezét legalább 7 napig megőrzi az alkalmazásnak az új gépen való elindulása után. A lemez tovább marad meg, ha a régi gép közben ki van kapcsolva, mert csak azok az órák számítanak, amikor működik. Erről a lemezről semmi nem indul el. Az `rdc repo deleted list` a legkorábbi eltávolítási időpontjával együtt mutatja. A `--keep-source` kapcsolóval addig marad meg, amíg egy ember a terminálnál nem törli: `rdc repo delete my-app@server-1 --now`.

Ha az alkalmazást mindazzal együtt szeretné visszaköltöztetni, amit azóta írtak bele, használja ugyanazt a parancsot a másik irányba. Ez azonnal lehetséges. Amíg a régi lemez megvan, csak a különbségek kerülnek átvitelre:

```bash
rdc repo migrate my-app --to server-1
```

Ehhez a rendszer a régi lemezt csak olvassa. A lemez megtartja a saját eltávolítási időpontját, így a régi gépen ekkor az alkalmazásnak két lemeze van: a használatban lévő és a régebbi. Az `rdc repo deleted list` mindkettőt megnevezi. A régebbit egy ember a terminálnál az `rdc repo delete my-app@server-1 --old-disk` paranccsal törli. Addig az alkalmazás nem törölhető, és nem költöztethető el újra.

Ha a régi lemezt úgy szeretné átvenni, ahogy van, az azóta beleírtak nélkül, először törölje az alkalmazást az új gépen, hogy két példánya soha ne fogadjon egyszerre új adatot, majd hozza vissza a régi lemezt:

```bash
rdc repo delete my-app@server-2
rdc repo undelete my-app@server-1
```

A forkokkal rendelkező alkalmazást a törléskor a címkéjével együtt kell megnevezni, itt: `my-app:latest@server-2`.

## Ha a költöztetés megszakad

A parancs megmondja, hol van az alkalmazás és az egyes forkok: a régi gépen, az újon, vagy a kettő között leállítva, hiánytalan adatokkal. Mindegyik mellett ott áll a folytatáshoz szükséges parancs. A legtöbb esetben ez újra ugyanaz az `rdc repo migrate`, amely mindkét gépet lekérdezi, és onnan folytatja, ahol a költöztetés megállt. Az `rdc repo status my-app` a még le nem zárult költöztetést is megnevezi, mindkét továbblépéssel: a befejező paranccsal és a költöztetést feladó paranccsal.

Ha fel szeretné adni a költöztetést, amíg az alkalmazás még a régi gépen van, adja meg ugyanazt a célt az `--abandon` kapcsolóval:

```bash
rdc repo migrate my-app --to server-2 --abandon
```

Az alkalmazás ott marad, ahol van, a célon várakozó másolat pedig törlődik. A parancs azt is megmondja, hogy az alkalmazás és a forkjai közül melyek futnak. A megszakadt költöztetés leállítva hagyja azt, ami előtte sem futott. Közvetlenül a megszakadás után előfordulhat, hogy a gép még indítja újra az alkalmazást: ilyenkor a parancs azt kéri, hogy néhány perc múlva futtassa újra. Ha a költöztetés ennél előrébb jár, a rendszer elutasítja a feladását, és megadja a befejező parancsot. Az `--abandon` olyan alkalmazásnál is működik, amelyet időközben töröltek a régi gépén. Az ilyen költöztetést csak ember adhatja fel, és csak addig, amíg a régi gép igazolja, hogy még megvan rajta a teljes lemez.

![Adattár élő átköltöztetése](/img/repo-migrate-flow.svg)

## Kapcsolók

| Kapcsoló | Leírás |
|---|---|
| `--to <place>` | Célgép vagy célfürt |
| `--provision <provider>` | Először kiépíti a célt egy felhőszolgáltatónál, például `hetzner` vagy `linode` |
| `--checkpoint` | Ez a verzió nem fogadja el. Az alkalmazás a saját lemezéről indul |
| `--bwlimit <limit>` | Átviteli korlát, például `12.5M`, `12Mi` vagy `100Mbps` |
| `--skip-dns` | A DNS-rekordok változatlanok maradnak |
| `--keep-source` | A régi lemezt addig tartja meg, amíg egy ember nem törli. E kapcsoló nélkül legalább 7 nap után törlődik |
| `--abandon` | Feladja a megszakadt költöztetést, amíg az alkalmazás még a régi gépen van |
| `--delta-base <guid>`, `--strategy <strategy>` | Az átállási delta haladó vezérlése. Lásd: [delta-átvitel](/hu/docs/repo-branching-delta) |

## Push vagy migrate

| | `repo push` | `repo migrate` |
|---|---|---|
| Művelet | Másolás | Áthelyezés |
| A forrás utána | Változatlan | Leáll, a lemeze legalább 7 napig megmarad, a `--keep-source` kapcsolóval pedig addig, amíg egy ember nem törli |
| Leállás | Nincs | Rövid átállás |
| DNS-frissítés | Nincs | Van, hacsak nincs `--skip-dns` |
| Jellemző felhasználás | Biztonsági mentés, tesztklón | Gépcsere |

## A maradványok eltakarítása

Adattárak törlése vagy sikertelen műveletek utáni helyreállítás után árva csatolási könyvtárak és zárfájlok maradhatnak. Nézze meg az előnézetet, majd törölje őket:

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Csak azok az erőforrások törlődnek, amelyekhez nem tartozik adattár-lemezkép, a nem üres csatolási könyvtárak pedig soha. Az összes lehetőséget lásd: [Takarítás](/hu/docs/pruning).

## Kapcsolódó oldalak

- [Adattárak](/hu/docs/repositories)
- [Élő átköltöztetés (oktatóanyag)](/hu/docs/tutorial-live-migration)
- [Átállási útmutató](/hu/docs/migration)
