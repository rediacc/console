---
title: "Kritikus szintű biztonsági mentések"
description: "Adjon meg védelmi célt annak az adattárnak, amely egy nap helyett legfeljebb perceket veszíthet, csendesítse le az alkalmazást hookkal, és hangolja a cellaméretet."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.6
language: hu
sourceHash: "ee55e3ed023ec27a"
---

# Kritikus szintű biztonsági mentések

Az az adattár, amely egy nap helyett legfeljebb perceket veszíthet, védelmi célt ad meg. A pillanatképek ekkor rövid időközönként futnak, csak a megváltozott cellák töltődnek fel, a fiók pedig figyeli a célt.

## Cél megadása

```bash
rdc backup churn mail --samples 12 --interval 5m
rdc backup strategy set nightly-hot --repo-rpo mail=15m
rdc backup strategy set nightly-hot --rpo 15m
```

1. Mérje meg az `rdc backup churn` paranccsal, mennyit változik az adattár. Az eredmény előrejelzést és cellaméret-javaslatot ad.
2. Adja meg a célt egyetlen adattárra a `--repo-rpo <repo>=<duration>` kapcsolóval, vagy a stratégia által lefedett összes adattárra az `--rpo <duration>` kapcsolóval (legalább `5m`, a `none` törli).
3. Olvassa el a parancs által kiírt havi költségbecslést. A mérés nélküli adattárat a parancs elutasítja, amíg a `churn` le nem futott, vagy meg nem adja a `--no-estimate` kapcsolót. A `--dry-run` megmutatja a változást, de nem írja be.

A cél egy veszteségi időablak: a visszaállítással még visszahozható utolsó változás és a hiba között eltelt idő, a feltöltési időt is beleértve. A célnál később befejeződő futás akkor is elmulasztott célnak számít, ha a pillanatkép sikerült. Az `rdc machine health` a cél mellett mutatja az elért értéket.

A változatlan adattár új pillanatkép helyett `unchanged` futást rögzít. Minden futásnak van határideje, így a lefagyott futást a rendszer leállítja, és az is elmulasztott célnak számít. Egy gép adattárai egyetlen futási helyen osztoznak.

## Riasztás elmulasztott célról

A céllal rendelkező folyam saját riasztást küld, ha a következő futása késik, vagy az utolsó három futása elmulasztotta a célt, folyamonként 6 óránként legfeljebb egyszer. A riasztás megnevezi a célt, az elért értéket és az okot. Az észlelés óránként fut, ezért a riasztás legfeljebb egy órával maradhat le a mulasztás mögött. A cél nélküli folyam a napi összefoglalóban marad.

## Mentés előtti hook

Az adattár két opcionális Rediaccfile-függvénnyel csendesítheti le az alkalmazását a befagyasztás idejére.

```bash
backup_prepare() { docker exec db psql -c "CHECKPOINT"; }
backup_finish()  { :; }
```

Forró futásnál lefut a `backup_prepare`, a fájlrendszer befagy, a `backup_finish` pedig ezután mindig lefut, sikertelen előkészítés után is. A feltöltés csak a `backup_finish` visszatérése után indul, így az alkalmazás a feltöltés alatt nincs visszatartva. Mindkét függvény időkorlátja alapértelmezés szerint 30 másodperc (legfeljebb 300), ezen túl a rendszer leállítja. A hookot használó pillanatkép `app-quiesced`, a hook nélküli `crash-consistent` jelölést kap. A hideg futás soha nem használja a hookot.

A hook az adattár kódja, és a mentés hitelesítő adatai nélkül fut. A hibázó vagy időtúllépő horgot a rendszer rögzíti és jelenti, az időtúllépő befejezés pedig azonnal riaszt, mert az alkalmazás még lecsendesített állapotban lehet.

## Cellaméret

Az alapértelmezett cella 4 MiB. A sok kicsi, szétszórt írást végző adattár, például egy levelezési tár, 1 MiB-os cellával jóval kevesebb bájtot tölt fel, a nagy, csoportosult írások viszont semmit sem nyernek a kisebb cellával. Az `rdc backup churn` méretet javasol, a `--repo-cell-size mail=1M` pedig a `strategy set` parancsnál alkalmazza.

A cellaméret módosítása elölről kezdi az adattár mentését: minden cella újra feltöltődik, és élő adatnak számít, amíg a megőrzés el nem dobja a régi láncot, és a régi rácson lévő forkok deduplikációja megszűnik. Az ütemezett futás magától soha nem változtatja meg a rácsot. Az olyan méretet, amely a lemezképet 262 144-nél több cellára vágná, a rendszer elutasítja.

## Kapcsolódó oldalak

- [Megőrzés és tárhely](/hu/docs/backup-restore-retention)
- [Ütemezett biztonsági mentések](/hu/docs/backup-restore-schedules)
- [Biztonsági mentések ellenőrzése és javítása](/hu/docs/backup-restore-verify)
