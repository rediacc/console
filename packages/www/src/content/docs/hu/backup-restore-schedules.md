---
title: "Ütemezett biztonsági mentések"
description: "Nevesített mentési stratégiák meghatározása, gépekhez kötése, ütemezésként telepítése a gépre, valamint a mentések futtatása, ellenőrzése és megszakítása."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.7
language: hu
sourceHash: "936f111711ac67ed"
---

# Ütemezett biztonsági mentések

A stratégia egy nevesített ütemezés mentési móddal, választható sávszélesség-korláttal, adattárszűrőkkel és megőrzési irányelvvel. A stratégiák gépekhez vannak kötve, és a telepítés a kötött stratégiákból ütemezett időzítőket hoz létre a gépen.

Gyakori beállítás egy óránkénti forró (hot) stratégia minden eredeti adattárhoz, és egy heti hideg (cold) stratégia azokhoz az adattárakhoz, amelyeknek [alkalmazáskonzisztens pillanatképek](/hu/docs/backup-restore-cold) kellenek. A közös cellák csak egyszer tárolódnak.

## Stratégia meghatározása

```bash
rdc backup strategy set hourly-hot --destination hosted --cron "0 * * * *" --mode hot --bwlimit 20M --enable
rdc backup strategy set weekly-cold --destination hosted --cron "15 3 * * 0" --mode cold --include orders,mail --enable
```

| Kapcsoló | Hatás |
|--------|--------|
| `--destination <name>` | A célhely címkéje. Tárat a `--target <storeId>` kapcsolóval választhat, lásd [Mentési célhelyek](/hu/docs/backup-destinations) |
| `--cron <expression>` | Ütemezés, például `"0 2 * * *"` |
| `--mode <hot\|cold>` | Mentési mód |
| `--bwlimit`, `--read-bwlimit`, `--cpu-limit` | Feltöltési, lemezolvasási és CPU-korlát. A `none` törli az utóbbi kettőt |
| `--include <repos>`, `--exclude <repos>` | Vesszővel elválasztott szűrők. Az egyik beállítása törli a másikat, a `none` törli a szűrőt |
| `--include-forks`, `--no-include-forks` | A stratégia által lefedett minden adattár forkjairól is mentés készül. Alapértelmezés szerint kikapcsolva |
| `--retention <spec>` | Például `last=7,daily=7,weekly=4,monthly=6`. A `none` eltávolítja. Hogy mely alkalmazásokra vonatkozik, lásd: [Irányelv megadása](/hu/docs/backup-restore-retention#declare-a-policy) |
| `--rpo`, `--repo-rpo`, `--repo-cell-size` | Lásd [Kritikus szintű biztonsági mentések](/hu/docs/backup-restore-critical) |
| `--enable`, `--disable` | A stratégia be- vagy kikapcsolása |

Az ismeretlen neveket a rendszer a stratégia mentésekor elutasítja.

A stratégiákat az `rdc backup strategy list` paranccsal listázhatja, az `rdc backup strategy show <name>` paranccsal tekintheti meg. Eltávolítani az `rdc backup strategy remove <name>` paranccsal lehet: az `--unbind` minden gépről leválasztja, a `--destination <name>` pedig csak egy célhelyet távolít el.

## Eredetik és forkok

A stratégia az eredetikről készít mentést. A fork munkapéldány, ezért a mentése nem kötelező. Az `--include` nélküli stratégia a datastore-on mindent lefed, a konfigurációban rögzített forkok kivételével. Az az adattár, amelyet a konfiguráció nem ismer, lefedve marad.

| Mit mentsen | Használja |
|------------|-----|
| Egy eredeti | `--include orders` |
| Egy fork | `--include orders:test` |
| Egy eredeti és a forkjai | `--include 'orders:*'` |
| Az összes fork | `--include-forks` |

Az `--include` a felsorolt nevekre szűkíti a stratégiát. Ha egy mindent lefedő stratégiához egyetlen forkot szeretne hozzáadni, adjon a forknak célértéket a `--repo-rpo orders:test=24h` kapcsolóval, vagy használjon egy második stratégiát. Az `--exclude orders` az eredetit hagyja ki, az `--exclude 'orders:*'` pedig a forkjait is.

Ha egy számítógépen az rdc eszközzel forkot hoz létre, töröl vagy léptet elő, a telepített ütemezés frissül. Változatlan marad viszont, ha a parancs az üzemeltetett szolgáltatáson keresztül futott, ha éppen fut egy mentés, és ha az időzítők nem neveznek meg fiókkiszolgálót. Az rdc ezt ilyenkor jelzi, és az `rdc backup schedule -m server-1` frissíti az ütemezést. Előléptetés után az eredeti megtartja a mentéseit, immár az előléptetett adatokkal.

Ha az eredetit törlik, vagy egy forkot átneveznek a konfigurációban, a forkból olyan eredeti lehet, amelyet az időzítők továbbra is kihagynak. Az `rdc backup status` megnevezi az ilyen alkalmazást, és 1-es kóddal lép ki.

Az rdc 4.0.1 verzióval telepített ütemezés a forkokról is mentést készít. A frissítés után futtassa le egyszer az `rdc backup schedule -m server-1` parancsot abból a konfigurációból, amelyből az ütemezést telepítette. A futás először kiírja a megmaradó eredetiket és a kihagyott forkokat, a `--dry-run` pedig ugyanezt írja ki változtatás nélkül. Az addig mentett forkokat egy figyelmeztetés nevezi meg, az azonosítóikkal együtt, mert egy másik konfigurációban valamelyikük eredetiként szerepelhet. A már tárolt pillanatképek nem törlődnek.

Az `--include-forks` használata előtt frissítse az rdc eszközt minden olyan számítógépen, amely közösen használja a konfigurációt: az rdc 4.0.1 a konfiguráció mentésekor eldobja ezt a beállítást.

## Kötés és telepítés

Az a stratégia, amely egyetlen géphez sincs kötve, soha nem kerül telepítésre. A kötés csak a helyi konfigurációt módosítja, ezért a gép a telepítésig változatlan marad.

1. Kötés: `rdc backup strategy bind hourly-hot --machine server-1`. Visszavonás az `unbind` paranccsal.
2. Előnézet: `rdc backup schedule -m server-1 --dry-run`. Minden stratégiát `created`, `updated`, `unchanged` vagy `removed` állapottal listáz.
3. Telepítés: `rdc backup schedule -m server-1`. Minden stratégia- vagy kötésmódosítás után futtassa újra. Ha az utolsó stratégiát is letiltották vagy leválasztották, a parancs eltávolítja az időzítőket a gépről. Addig tovább futnak. Előtte megerősítést kér, mert ezzel a gép minden ütemezett mentése leáll, és egy másik konfiguráció időzítői ugyanolyannak tűnhetnek. Szkriptben az `--adopt-origin` kapcsoló erősíti meg.

A telepítés csak a megváltozott tartalmú ütemezéseket érinti, ezért az ismételt futtatás nem csinál semmit. Ha egy módosítandó stratégiához éppen fut egy mentés, a telepítés leáll, és azt javasolja, hogy szakítsa meg, vagy adja meg a `--force` kapcsolót. Ez a következő ütemnél alkalmazza a módosítást, a futás leállítása nélkül. A `--reset-failed` sikeres telepítés után törli a gép nyilvántartásából a korábbi sikertelen futásokat. Alapértelmezés szerint ki van kapcsolva, hogy a korábbi hibák láthatók maradjanak a riasztás számára.

A telepítés összeveti az új időzítőket a gépen lévőkkel. Megnevez minden olyan eredeti adattárat, amelyről ritkábban készülne mentés, és megadja a leghosszabb kihagyást vagy a heti mentések számát, a módosítás előtt és után. Az egy órán belüli több mentés egynek számít. Ha egy ember futtatja, tájékoztatást kap, és a telepítés folytatódik, az AI-ügynököt viszont a rendszer elutasítja. A közvetlenül a gépen, `systemctl edit` paranccsal beállított időpont érvényben marad, és nem kerül összehasonlításra.


## Futtatás, ellenőrzés és megszakítás

```bash
rdc backup run weekly-cold -m server-1
rdc backup status -m server-1
rdc backup cancel weekly-cold -m server-1
```

A `run` azonnal elindít egy mentést, akkor is, ha nincsenek telepített időzítők. A `status` az időzítőket, a legutóbbi eredményeket és célhelyenként egy sort mutat, és megnevez minden olyan adattárat, amelynek saját mentése leállt. Az a fork, amelyet egyetlen ütemezés sem fed le, nem kötelezőként jelenik meg a listában, és nem számít észrevételnek. A stratégia nevét elhagyva a parancs mindegyikre vonatkozik.

## A nagy adattárakat tartsa távol a gyakori stratégiáktól

A nagy, teljesen újra előállítható adattár, illetve az, amelynek a mentése tovább tartana az időköznél, heti stratégiába való. Ehhez használja az `--include` kapcsolót, mert a túlfutás alatt minden időzítőindítás kimarad ([Hideg pillanatképek](/hu/docs/backup-restore-cold)). Gyakran elég csak a nyers forrásokat menteni.

## A pool tárhelye és a megszakítások

Minden futás a datastore pillanatnyi pillanatképéből dolgozik, így az adatok konzisztensek maradnak, miközben az adattárak tovább írnak. A futás végéig ez a pillanatkép lefoglalva tartja a közös blokkokat, ezért a törlések és a [trimmelések](/hu/docs/repositories-storage#reclaim-space-with-trim) kevesebb helyet szabadítanak fel. A lefoglalt mennyiséget a [tárhely állapotjelentése](/hu/docs/monitoring#storage-health) mutatja. A leállítás vagy újraindítás megszakítja az átvitelt, és a következő futás a már eltárolt celláktól folytatja.

## Kapcsolódó oldalak

- [Biztonsági mentés és visszaállítás](/hu/docs/backup-restore)
- [Mentési célhelyek](/hu/docs/backup-destinations)
- [Megőrzés és tárhely](/hu/docs/backup-restore-retention)
