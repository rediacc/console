---
title: "Adattárak tárhelye és méretezése"
description: "Méretezze át az adattárat, adja vissza a felszabadult helyet a poolnak trimmel, és hagyja, hogy a gép automatikusan növelje és trimmelje az adattárakat."
category: "Guides"
tags:
  - repositories
  - storage
subcategory: workloads
order: 4.1
language: hu
sourceHash: "b29fc2faf638eb21"
---

# Adattárak tárhelye és méretezése

Az adattár mérete maximum, nem foglalás: az adattár csak a ténylegesen kiírt adatokhoz foglal helyet a datastore-on. Három eszközzel kezelhető: a maximumot az átméretezés adja meg, a trim visszaadja a felszabadult blokkokat a poolnak, a méretirányelv pedig mindkettőt automatikusan elvégzi.

## Átméretezés

```bash
rdc repo expand my-app --size 5G    # online, grow-only, zero downtime
rdc repo resize my-app --size 20G   # offline, grow or shrink
```

A `repo expand` csatolt adattárnál is működik, és nem tud zsugorítani. A `repo resize` előtt le kell csatolni az adattárat (`rdc repo down my-app --unmount`).

## Hely visszanyerése trimmel

Az adattáron belüli fájlok törlése csak az adott adattár számára szabadít fel helyet. A `repo trim` visszaadja ezeket a blokkokat a datastore közös pooljának, online, leállás nélkül.

```bash
rdc repo trim -m server-1                  # every mounted repository plus the datastore
rdc repo trim my-app                       # one repository
rdc repo trim -m server-1 --report-only    # show reclaimable space, trim nothing
rdc repo trim -m server-1 --docker         # also clear stopped containers, dangling images and build cache
```

- Az aktív biztonsági mentés alatt álló adattárat kihagyja és jelzi, mert a mentés még hivatkozik a blokkjaira.
- Az első után közvetlenül futtatott második trim 0 bájtot jelent. Ez rendben van.
- A `--docker` sosem távolít el címkézett lemezképeket. A `--docker-volumes` a nem használt köteteket is eltávolítja, ami adatot töröl, és csak a CLI-ből érhető el. A `--docker` biztonsági mentés közben is lefut.

Az adattár Docker-tárhelyének alaposabb takarításához használja az `rdc repo prune` parancsot (`--apply` nélkül csak próbafutás).

## Automatikus méretirányelv

Az irányelv bekapcsolja az online automatikus növekedést és az ütemezett trimeket. A gép néhány percenként alkalmazza az irányelveket.

```bash
rdc repo policy set -m server-1 --auto-trim true                       # machine-wide default
rdc repo policy set my-app --auto-grow true --max-quota 50G            # per repository
rdc repo policy get my-app                                             # stored and effective policy
```

| Kapcsoló | Jelentés | Alapértelmezés |
|---|---|---|
| `--auto-grow` | Online növelés, ha a fájlrendszer átlépi a küszöböt | kikapcsolva |
| `--max-quota` | Az automatikus növekedés felső határa. Az `--auto-grow` mellett kötelező: a megadása a pool túlfoglalásához adott hozzájárulás | nincs |
| `--grow-threshold` | A fájlrendszer foglaltsági százaléka, amely növelést indít | 85 |
| `--grow-step` | A lépésenkénti növekedés: abszolút (`10G`) vagy százalék (`20%`) | 20% |
| `--grow-when-free-bytes` | Akkor is növel, ha a szabad hely e méret alá esik | kikapcsolva |
| `--auto-trim` | Ütemezett trimek futtatása | kikapcsolva |
| `--trim-interval` | A trimek közötti minimális órák száma | 24 |

Védőkorlátok:

- Az automatikus növekedés nem indul el, ha a pool szabad helye a tartalék alatt van.
- Az automatikus növekedés vár ugyanazon adattár két növelése között, és sosem lépi túl a `--max-quota` értéket.
- Semmi sem zsugorodik automatikusan. A maximum továbbra is kézzel, leválasztott adattárnál, a `repo resize` paranccsal csökkenthető.
- Az adattárankénti beállítás felülírja a gép szintű alapértelmezést, az ismételt `policy set` pedig csak a megadott kapcsolókat módosítja.

Ugyanezzel a paranccsal állíthatók be az [erőforráskorlátok](/hu/docs/repositories-limits) is.

## Kapcsolódó oldalak

- [Adattárak](/hu/docs/repositories)
- [Takarítás](/hu/docs/pruning)
- [Megfigyelés](/hu/docs/monitoring)
