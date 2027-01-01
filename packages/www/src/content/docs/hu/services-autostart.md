---
title: "Automatikus indítás rendszerindításkor"
description: "Csatolja az adattárakat, és indítsa el szolgáltatásaikat automatikusan a gép rendszerindításakor."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.4
language: hu
sourceHash: "9bc1fad33a3b86cb"
---

# Automatikus indítás rendszerindításkor

Automatikus indítás nélkül a gép újraindítása után az adattárakat kézzel kell csatolni és elindítani. Bekapcsolt automatikus indítás esetén a gép rendszerindításkor csatolja az adattárat, elindítja a Docker-démonját, és lefuttatja az `up()` függvényt. Leállításkor lefuttatja a `down()` függvényt, leállítja a démonokat, és bezárja a titkosított köteteket.

Az automatikus indítás bekapcsolása kulcsfájlt tárol az adattárhoz a gép lemezén. Bárki, akinek root hozzáférése van a géphez, a lemezkulcs nélkül csatolhatja az adattárat. Ezt előbb vesse össze a fenyegetési modellel.

## Bekapcsolás és kikapcsolás

```bash
rdc repo admin autostart enable my-app    # asks for the disk key
rdc repo admin autostart enable           # every repository
rdc repo admin autostart disable my-app   # removes the key file
rdc repo admin autostart list -m server-1
```

A lemezkulcs az automatikus indítás alatt is működik. A kikapcsolás eltávolítja a tárolt kulcsot.

## Gépek közötti átvitel után

A `repo push`, `repo pull` vagy egy átköltöztetés után az új gépen lévő kulcsfájl már nem egyezik. Bekapcsolt automatikus indítás esetén az `rdc repo up` ezt észleli, újra létrehozza a kulcsfájlt, és ezt írja ki: `Refreshing keyfile credential for <guid>`. A lemezkulcs soha nem változik. Kikapcsolt automatikus indítás esetén az ellenőrzés kimarad, és a hiba nem akadályozza a telepítést.

## Helyreállítás rendszerindítás után

Egy időszakos egyeztető folyamat helyreállítja a rendszerindítás után leálló adattárakat. Lásd: [Automatikus indítás és helyreállítás](/hu/docs/autostart-recovery).

## Kapcsolódó oldalak

- [Szolgáltatások](/hu/docs/services)
- [Automatikus indítás és helyreállítás](/hu/docs/autostart-recovery)
- [Adattárak](/hu/docs/repositories)
