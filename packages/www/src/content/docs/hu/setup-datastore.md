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
sourceHash: "8b5c69a747065ee2"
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

Az átméretezés futás közben végezhető, az `rdc datastore list` által kiírt datastore-névvel:

```bash
rdc datastore resize ds-server-1 --size 200G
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
| Leválasztás a gépéről | `rdc datastore detach <datastore>` |
| Datastore forkolása | `rdc datastore fork <datastore> --tag <tag>` |
| Törlés | `rdc datastore delete <datastore>` |

## Kapcsolódó oldalak

- [Gép beállítása](/hu/docs/setup) a háromparancsos kezdéshez
- [Architektúra](/hu/docs/architecture) a két háttér összehasonlításához
- [Kubernetes](/hu/docs/kubernetes) a fürtökhöz és a tartós kötetekhez
- [Adattárak](/hu/docs/repositories) az adattárak létrehozásához és átméretezéséhez
