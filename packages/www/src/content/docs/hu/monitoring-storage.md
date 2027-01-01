---
title: "Megfigyelés: tárhely állapota és scrub"
description: "Nézze meg a tárhelyállapot-jelentésben a kvótát, a megosztott és a visszanyerhető helyet, és ellenőrizze a datastore heti sértetlenségi scrubját."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.2
language: hu
sourceHash: "11b9b44331887555"
---

# Megfigyelés: tárhely állapota és scrub

Az adattár csak a benne tárolt adatokhoz foglal lemezt, a forkok pedig a változatlan adatokat a szülőjükkel közösen használják. A tárhelyállapot-jelentés megmutatja, mennyibe kerül valójában az egyes adattár a poolnak, a heti scrub pedig észleli a csendes adatsérülést.

## Tárhelyállapot-jelentés

```bash
rdc machine status server-1 --storage-health
```

| Oszlop | Jelentés |
|---|---|
| Quota | A maximális méret, ameddig az adattár nőhet |
| Allocated | Amennyit az adattár jelenleg elfoglal a poolban |
| Unique | Csak ehhez az adattárhoz tartozó adatok |
| Shared | A forkokkal és más kapcsolódó adattárakkal megosztott adatok |
| Reclaimable | Lefoglalt, de már nem használt hely; az [`rdc repo trim`](/hu/docs/repositories-storage#reclaim-space-with-trim) visszaadja. Leválasztott állapotban `-` |
| Discards | Visszakerül-e a poolba az adattáron belül felszabadított hely |
| Divergence | Az adattár csak hozzá tartozó része |
| Frag | Töredezettségi pontszám; tájékoztató jellegű |

A kvóta és a foglalás szándékosan különbözik. A 20 GB kvótájú, 6 GB-ot tároló adattár körülbelül 6 GB-ot foglal a poolból, így az összes kvóta meghaladhatja a pool méretét.

A táblázat alatt a pool összefoglalója a telítettséget és azt mutatja, mennyi helyet kötnek le a mentési pillanatképek. Amíg egy biztonsági mentés fut, a pillanatképe továbbra is hivatkozik a megosztott adatokra, így a törlések és a trimek a ciklus végéig kevesebb helyet szabadítanak fel. A megszakadt mentések elavult pillanatképei automatikusan, vagy az `rdc machine prune` paranccsal törlődnek. Egy második összefoglaló a virtuális méretet, az egyedi adatot, a megosztott adatot és a hatékonyságot adja meg. Egy szülő sok forkja esetén a 100% közeli hatékonyság normális.

A vizsgálat 5–15 másodpercig tart.

### A töredezettségről

A Frag oszlop adatbázis- és konténerterhelés alatt magas értéket mutat, és SSD-n nem jelzi előre az olvasási sebességet. Szándékosan nincs töredezettségmentesítő parancs: a töredezettségmentesítés megszüntetné a forkok és pillanatképek adatmegosztását, és felduzzaszthatná a pool használatát.

## Heti scrub

Minden gép hetente lefuttatja a datastore-ja sértetlenségi scrubját, vasárnap a gép ideje szerint 02:00-kor, legfeljebb egy órás véletlen késleltetéssel, alacsony (idle) I/O-prioritással. SSD-n 100 GB-onként körülbelül 8 percre számítson. Az ütemezés a Rediacc-ügynök telepítésekor vagy frissítésekor automatikusan beállítódik.

A legutóbbi eredmény az `rdc machine status server-1 --system --output json` parancs `scrub_status` mezőjében látható.

| Állapot | Jelentés |
|---|---|
| `ok` | A legutóbbi scrub nem talált hibát |
| `never_run` | A scrub ütemezve van, de még nem futott le |
| `overdue` | A legutóbbi scrub több mint 14 napja volt |
| `errors_found` | Ellenőrzőösszeg-eltérések; lásd a `total_errors` és az `uncorrectable` mezőt |
| `failed` | A scrub hibával lépett ki |

A nem javítható blokkok nem hozhatók helyre, mert az egylemezes datastore-on nincs második másolat. Állítsa vissza az érintett adattárat a legutóbbi biztonsági mentésből ([Biztonsági mentés és visszaállítás](/hu/docs/backup-restore)).

### Scrub futtatása most

Áramszünet vagy lemezre való átköltöztetés után:

```bash
rdc term connect server-1 -c "sudo systemctl start rediacc-scrub.service"
```

A parancs akkor ér véget, amikor a scrub elkészült, és nem ír ki eredményt. Az eredményt a `scrub_status` mutatja.

## Kapcsolódó oldalak

- [Megfigyelés](/hu/docs/monitoring)
- [Adattárak](/hu/docs/repositories)
- [Korlátok és kvóták](/hu/docs/limits)
