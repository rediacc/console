---
title: "Mentési pillanatképek"
description: "Hogyan működnek a darabtáras pillanatképek, mennyit vesznek el a kvótából, és mit nem garantálnak."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.1
language: hu
sourceHash: "0d7c86a79b40bf93"
---

# Mentési pillanatképek

A pillanatkép egy adattár teljes, titkosított, adott időpontbeli másolata. A mentési tárban már meglévő adat soha nem töltődik fel kétszer. Az alábbi tulajdonságok ebből következnek.

## Tulajdonságok

- **Csak a változások kerülnek valamibe.** Az első futás minden kiírt adatot feltölt. A későbbi futások csak a megváltozott, a tárban még nem lévő adatot töltik fel.
- **Az azonos adat egyszer tárolódik.** A pillanatképek megosztják a változatlan adataikat, és ugyanígy egy adattár és a [forkjai](/hu/docs/tutorial-forking) is.
- **A visszaállítás nem lassul az idővel.** Minden pillanatkép közvetlenül visszaállítható, nem kell növekmények láncát lejátszani. A soha ki nem írt terület üres marad, így a visszaállítás csak annyi lemezterületet foglal, amennyire az adatnak szüksége van.
- **Minden pillanatkép önmagában is teljes.** Nem kell teljes mentést megtartani, és egy sérült növekmény sem teszi érvénytelenné a későbbieket.
- **Az ellenőrzés minden tárolt darabot összevet az ellenőrzőösszegével.** Lásd: [Ellenőrzés és javítás](/hu/docs/backup-restore-verify).
- **A megszakított futás folytatódik.** A már megérkezett adatot a gép nem küldi el újra.

## Parancsok

```bash
rdc backup snapshot my-app
rdc backup snapshot my-app --dry-run
rdc backup snapshot my-app --cold
rdc backup snapshot my-app --reseed
```

| Kapcsoló | Hatás |
|--------|--------|
| `--dry-run` | Csak tervet készít. Licenc és fiókkiszolgáló ehhez is kell |
| `--cold` | Leállítja a konténereket a befagyasztás idejére. Lásd: [Hideg pillanatképek](/hu/docs/backup-restore-cold). Nem kombinálható a `--dry-run` kapcsolóval |
| `--reseed` | Nem bízik a helyi horgonyban, és a teljes leltárt feltölti. A kvótát újra terheli |
| `--accept-identity-change` | A lemezképet tekinti az új alapnak, ha az adattár titkosítási azonossága megváltozik, vagy az adattár zsugorodik. Ütemezett futás soha nem használja |
| `--bwlimit <rate>` | Feltöltési korlát, alapértelmezés szerint korlátlan |
| `--read-bwlimit <rate>` | A lemezkép lemezről olvasásának korlátja (alapértelmezés: `50M`, `0` = korlátlan) |
| `--parallelism <n>` | Az egyszerre feltöltött darabok száma (alapértelmezés: 4) |
| `--hash-parallelism <n>` | Kivonatoló szálak száma (alapértelmezés: 1, `0` = CPU-nként egy, legfeljebb 16) |
| `--cpu-limit <percent>` | A CPU-használat felső határa, 1-100 (alapértelmezés: 50) |

## Költség

A kvóta a deduplikáció utáni, fizikailag egyedi tárolt bájtokat számolja, ezért egy lassan változó adattár harminc pillanatképe közel annyiba kerül, mint egy. Az `rdc backup usage` a tárolt bájtokat mutatja a kvótához képest. A csomagok keretei az [árak oldalán](/hu/pricing) találhatók. Free licences gépen nincs üzemeltetett mentés: a mentési parancsokat a rendszer elutasítja, és az üzenet magasabb csomagra váltást javasol.

## Amit a pillanatkép nem garantál

- **Egyszerre egy adattár.** Két egymástól függő adattár nem rögzül összehangolt párként.
- **Nem folyamatos replikáció.** A legutóbbi pillanatkép óta történt írások elveszhetnek.
- **Nem tanúsított WORM.** A cellák csak létrehozhatók, a gép engedélyével nem lehet törölni, a törlés pedig a kiszolgáló oldalán, a megőrzés szerint történik. Ez megakadályozza, hogy egy feltört gép megsemmisítse a saját mentéseit, de nem megfelelőségi tanúsítás.

## Kapcsolódó oldalak

- [Biztonsági mentés és visszaállítás](/hu/docs/backup-restore)
- [Mentési célhelyek](/hu/docs/backup-destinations)
- [Megőrzés és tárhely](/hu/docs/backup-restore-retention)
