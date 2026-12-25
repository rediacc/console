---
title: "Automatikus indítás és helyreállítás"
description: "Hogyan indítja el az automatikus indítás az adattárakat rendszerindításkor, hogyan állítja helyre az időszakos egyeztető a később leálló adattárakat, és hogyan vizsgálhatja a helyreállítás állapotát."
category: "Guides"
tags:
  - operations
  - containers
subcategory: operations
order: 5
language: hu
sourceHash: "03b14ffb143cdc05"
---

# Automatikus indítás és helyreállítás

Az automatikus indítással beállított adattárak rendszerindításkor maguktól elindulnak. Ha később valamelyik leáll, egy időszakos egyeztető újraindítja, rákérdezés és kézi beavatkozás nélkül. Az automatikus indítás be- és kikapcsolását az [Automatikus indítás rendszerindításkor](/hu/docs/services-autostart) oldal ismerteti.

## Hogyan működik az automatikus indítás

Az automatikus indítás bekapcsolása egy véletlenszerű kulcsfájlt ad hozzá második feloldási módként az adattár titkosított kötetéhez, így a gép a lemezkulcs nélkül is fel tudja csatolni. A lemezkulcs változatlanul működik. Rendszerindításkor a `rediacc-autostart.service` egység csatol minden automatikusan induló adattárat, elindítja a Docker-démonját, és lefuttatja a Rediaccfile `up()` hookját. Leállításkor lefuttatja a `down()` hookot, leállítja a Dockert, és lezárja a köteteket.

> **Biztonsági megjegyzés:** a kulcsfájl a lemezkulcs nélkül is megnyitja az adattárat. Aki root jogosultsággal rendelkezik a gépen, csatolhatja az automatikusan induló adattárakat. Ezt mérlegelje a fenyegetettségi modell alapján, mielőtt érzékeny adattárakon bekapcsolja az automatikus indítást.

A gyors kulcsfájlos feloldás bevezetése előtt létrehozott adattáraknál minden csatoláskor több másodperces kulcsszármaztatás történik. Az átalakításuk a gépen végzett üzemeltetői feladat, leválasztott adattárral.

## Az időszakos egyeztető

Az indításkori automatikus indítás rendszerindításonként egyszer fut, a router watchdog pedig csak azokat a konténereket indítja újra, amelyek egy csatolt adattárban vannak, futó Docker-démonnal. A többit az egyeztető intézi. A `rediacc-autostart-reconcile.timer` egység körülbelül 3 percenként lefut, és minden automatikusan induló adattárat ellenőriz:

1. Fel van csatolva a kötet?
2. Fut a Docker-démonja?
3. Futnak a szolgáltatásai?

Ha egy ellenőrzés sikertelen, az egyeztető a kulcsfájllal csatolja a kötetet, elindítja a démont, és lefuttatja az `up()` hookot. A rendben működő adattárakat, a futó [hideg biztonsági mentés](/hu/docs/backup-restore-cold) alatt álló adattárakat és a várakozási ablakban lévő adattárakat kihagyja.

| Réteg | Mit kezel |
|-------|---------|
| Router watchdog | Rendben működő adattárban összeomlott konténert |
| Egyeztető | Olyan adattárat, amelynek a kötete vagy a Docker-démonja eltűnt |

## Várakozás és hibajelölők

Ha egy adattárat nem sikerül helyreállítani, az egyeztető egyre hosszabb várakozás után próbálkozik újra.

| Hibák száma | Várakozás a következő próbálkozás előtt |
|---------------|------------------------------|
| 1 | 1 perc |
| 2 | 2 perc |
| 3 | 5 perc |
| 4 | 15 perc |
| 5 | 30 perc |
| 6 vagy több | 60 perc |

5 egymást követő sikertelen kísérlet után az egyeztető jelölőfájlt ír, és hibát naplóz. A jelölő a naplóforgatást is túléli, és azt jelzi, hogy az adattár üzemeltetői beavatkozást igényel. Az automatikus helyreállítás folytatódik, 60 percenként egy kísérlettel. A sikeres helyreállítás eltávolítja a jelölőt.

Gyakori okok:

- Nem megbízható vagy lejárt adattárlicenc.
- Törölt kulcsfájl, ami után lemezkulcs nélkül nem lehet csatolni.
- Hibás Rediaccfile, például szintaktikai hiba vagy mindig sikertelen `up()`.

## A helyreállítás vizsgálata

```bash
systemctl list-timers rediacc-autostart-reconcile.timer
journalctl -u rediacc-autostart-reconcile.service --since "1 hour ago"
ls /var/lib/rediacc/reconcile/failed/
```

Minden jelölőfájl neve egy adattár GUID-ja. A hozzá tartozó nevet az `rdc repo list` paranccsal találja meg. Az ok elhárítása után 60 percen belül megtörténik a következő kísérlet. Ha azt szeretné, hogy már az időzítő következő lefutásakor újra próbálkozzon, törölje a jelölőt és a mentett várakozást:

```bash
rm /var/lib/rediacc/reconcile/failed/<guid> /var/lib/rediacc/reconcile/<guid>.json
```

## Kapcsolódó oldalak

- [Automatikus indítás rendszerindításkor](/hu/docs/services-autostart)
- [Biztonsági mentés és visszaállítás](/hu/docs/backup-restore)
