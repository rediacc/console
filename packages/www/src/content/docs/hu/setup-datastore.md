---
title: "Datastore-ok"
description: "A titkosított adattárakat tartalmazó tárterület méretezése, bővítése és hátterének kiválasztása."
category: "Guides"
tags:
  - getting-started
  - storage
subcategory: setup
order: 3.1
language: hu
sourceHash: "b56c2d2afe204f83"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
---

# Datastore-ok

A datastore a gépen lévő tárterület, amely a gép titkosított adattárait tartalmazza. Az `rdc machine setup` alapértelmezetten helyi datastore-t hoz létre a kiszolgáló saját lemezén. Ez a háttér szinte minden egygépes telepítéshez megfelel, és a kiszolgálón kívül semmit nem igényel.

## A datastore méretezése

Az `rdc machine setup` `--datastore-size` kapcsolója a rendelkezésre álló lemez százalékát (`95%`, az alapértelmezés) vagy abszolút méretet fogad el, például `50G` vagy `1T`. Az adattárakat külön, a `repo create` futtatásakor méretezi, és futás közben is növelhetők, ezért nincs szükség túlméretezésre.

A gép szabad helyének ellenőrzése:

```bash
rdc machine status server-1 --system
```

## A datastore bővítése

A további helyi datastore, vagyis az, amelyet az `rdc datastore list` kiír, leállított állapotban méretezhető át. Állítsa le az adattárait, válassza le, méretezze át, majd csatolja újra:

```bash
rdc datastore detach ds-server-1
rdc datastore resize ds-server-1 --size 200G
rdc datastore attach ds-server-1 --to server-1
```

Ha az átméretezés megszakad, futtassa újra ugyanazt a parancsot. Befejezi, ami hátravolt.

A Cephen lévő datastore csak növelhető, és csatolt állapotban növekszik. Ezt azon a gépen futtassa, amelyik tartja:

```bash
sudo renet datastore expand --name ds-server-1 --size 200G
```

Az `rdc machine setup` által létrehozott datastore nincs benne ebben a listában. Bővítse használat közben, magán a gépen:

```bash
sudo renet datastore expand --path /mnt/rediacc --size 200G
```

A datastore-on belüli adattárköteteket külön kell bővíteni az `rdc repo expand` (futó adattár) vagy az `rdc repo resize` (leállított adattár) paranccsal.

## Ceph használata megosztott tárhelyként

Megosztott vagy horizontálisan bővíthető tárhelyhez hozza létre a datastore-t inkább egy külső Ceph-fürtön. A datastore egy Ceph blokk-lemezképen (RBD) található, áthelyezhető a gépek között, és a rajta készített forkok ugyanolyan gyorsak, mint a helyi datastore-on.

```bash
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image datastore-server1 --size 100G
```

| Kapcsoló | Leírás |
|--------|-------------|
| `--backend <type>` | `local` (a gép saját lemezén, a gépen marad) vagy `rbd` (Ceph, gépek között áthelyezhető) |
| `--pool <name>` | Ceph-pool, alapértelmezés szerint `rbd` |
| `--image <name>` | RBD-lemezkép neve, alapértelmezés szerint a datastore neve |
| `--cluster <name>` | A datastore-t Kubernetes-fürthöz köti; ekkor csak Kubernetes-adattárakat tartalmaz |

A konfiguráció csak a pool és a lemezkép nevét tárolja. A Ceph kulcsfájljai (keyring) a gépeken maradnak.

## Adattár létrehozása megadott datastore-on

```bash
rdc repo create my-app --datastore ds-server-1 --size 10G
```

## Datastore áthelyezése vagy megszüntetése

| Feladat | Parancs |
|------|---------|
| Állapot megjelenítése | `rdc datastore status <datastore>` |
| Csatolás másik géphez | `rdc datastore attach <datastore> --to <machine>` |
| Átvétel egy megszűnt géptől | `rdc datastore attach <datastore> --to <machine> --force` |
| Leválasztás a gépéről | `rdc datastore detach <datastore>` |
| Datastore forkolása | `rdc datastore fork <datastore> --tag <tag>` |
| Törlés | `rdc datastore delete <datastore>` |

A Cephen lévő datastore egyszerre egyetlen géphez tartozik. A `--force` kizárja a régi gépet, és amikor az visszatér, békén hagyja a datastore-t. Ehhez a datastore-t használó minden gépen naprakész verzió kell: frissítse mindegyiket az `rdc machine setup <machine>` paranccsal, és indítsa újra egyszer. A régebbi verzió nem tudja, kié a datastore, és másodszor is csatolhatja, ami tönkreteszi az adatokat. Ráadásul az összes datastore-jához egyetlen Ceph-kapcsolatot használ, ezért ha az egyikből kizárják, a többi is leáll.

Ha egyetlen gép sincs tulajdonosként feljegyezve, lehet, hogy utoljára egy régebbi verzió használta a datastore-t, és a `--force` önmagában elutasításra kerül. Az `--old-machine-is-gone` kapcsolót csak akkor adja hozzá, ha az a gép kikapcsolva marad, vagy soha többé nem indítja el a régi verzióját. Forkot nem lehet átvenni egy megszűnt géptől: készítsen új forkot a szülőjéből.

Minden gép Ceph-kulcsának szüksége van a `mon 'profile rbd'` és az `osd 'profile rbd pool=<pool>'` jogosultságra. Szűkebb kulccsal a datastore újraindítás után leválasztva marad, és a `--force` elutasításra kerül.

## Kapcsolódó oldalak

- [Gép beállítása](/hu/docs/setup) a háromparancsos kezdéshez
- [Architektúra](/hu/docs/architecture) a két háttér összehasonlításához
- [Kubernetes](/hu/docs/kubernetes) a fürtökhöz és a tartós kötetekhez
- [Adattárak](/hu/docs/repositories) az adattárak létrehozásához és átméretezéséhez
