---
title: A biztonsági mentés korlátai és kvótája
description: A Rediacc biztonsági mentéseinek párhuzamossági, megőrzési és tárhelykvóta-korlátai.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.2
language: hu
sourceHash: "d244d01bbed443e3"
---

# A biztonsági mentés korlátai és kvótája

A biztonsági mentéseket párhuzamossági szabályok, megőrzési irányelv és előfizetésenkénti tárhelykvóta korlátozza.

## Korlátok

| Korlát | Érték |
|---|---|
| Pillanatképek adattáranként | A tárhelykvótán túl nincs korlát. Minden pillanatkép önállóan visszaállítható |
| Egy adattár egyidejű pillanatképei | 1. A második futás kimarad, nem kerül sorba. Futtassa újra később |
| Egyidejű hideg pillanatképek | 1 datastore-onként. A második `rdc backup snapshot --cold` futtatását a rendszer azonnal elutasítja, és semmit nem állít le |
| Mentés gyakorisága | Nincs minimális időköz. A feltöltési sebességet az `rdc backup strategy set <name> --bwlimit "6M"` paranccsal korlátozhatja |
| Gépek közötti mentés | Támogatott. A célon elegendő hely kell a datastore-on |

## Megőrzés

A megőrzést az `rdc backup retention set` paranccsal és a `--keep-last`, `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly` vagy `--keep-within` kapcsolókkal adhatja meg. A megőrzést a kiszolgáló érvényesíti. Az irányelv előnézete az `rdc backup retention preview` paranccsal kérhető. Az `rdc backup retention clear` eltávolítja az irányelvet, és újra a csomag vagy a kiszolgáló alapértelmezése érvényes. Ezekre az értékekre minden csomagnak saját felső határa van.

## Tárhelykvóta

A pillanatképek az üzemeltetett darabtárba kerülnek, amelyet előfizetésenként **fizikailag egyedi tárolt bájtokban** mérünk: vagyis abban, ami a deduplikáció után megmarad. A pillanatképek és az egy forkcsaládba tartozó adattárak közös adatai csak egyszer számítanak. A csomagonkénti kvóta az [áraknál](/hu/pricing) található. Egy előfizetéshez egyedi felülírás is tartozhat, ezért ellenőrizze a tényleges értéket:

```bash
rdc backup usage
```

A regisztrált (ingyenes) fiókoknak nincs üzemeltetett tárhelyük, ők a saját S3-tárukba mentenek.

A kvótát az adatok mozgatása előtt ellenőrzi a rendszer. A kvótát túllépő pillanatképet a rendszer akkor utasítja el, amikor a gép feltöltést kér. A kvóta pontos elérése megengedett, egy bájttal több már nem. A folyamatban lévő feltöltések is felhasználtnak számítanak. A kvóta túllépése soha nem töröl semmit: az új feltöltések leállnak, a meglévő pillanatképek megmaradnak.

## Ha az előfizetés lejár

A mentési tárhely csak olvashatóvá válik. A meglévő pillanatképek olvashatók maradnak, újak nem töltődnek fel. Ha egy fizetős csomag véget ér, és a fiók a Free csomagra kerül, az adatok legalább **30 napig** maradnak meg, utána törlődnek. Ha az előfizetés úgy jár le, hogy a fiók nem kerül át a Free csomagra, az adatok **60 napig** maradnak meg. A felfüggesztés önmagában semmit sem töröl. Az előfizetéshez tartozó visszatérítés szünetelteti a törlést.

Az `rdc repo push` paranccsal készített, gépek közötti másolatok nem használják ezt a kvótát. Ezek a cél datastore-jára kerülnek, és annak szabad helye korlátozza őket.

## Kapcsolódó oldalak

- [Mentési célhelyek](/hu/docs/backup-destinations)
- [Biztonsági mentés és visszaállítás](/hu/docs/backup-restore)
- [Korlátok és kvóták](/hu/docs/limits)
