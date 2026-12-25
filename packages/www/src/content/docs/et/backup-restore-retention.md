---
title: "Varukoopiate säilitus ja salvestus"
description: "Deklareeri, kui palju hetktõmmiste ajalugu hoida, viivita hävitavaid päringuid ning loe elavat ja ootel salvestust."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.4
language: et
sourceHash: "d9a509cf877e79ad"
sourceCommit: "40f8fc93310ad83b65425f5bbaf96d61ceaf756e"
---

# Varukoopiate säilitus ja salvestus

Server jõustab säilitust tükihoidla üle, seega kliendipoolset kärpimist pole vaja. Poliitika kuulub hoidla põlvnemisliinile: hoidla ja selle hargnemised jagavad ühte ajalugu ning nimele seatud poliitika katab kogu perekonna. Iga varundusvoogu (üks hoidla ühes masinas) kaitstakse ka eraldi, nii et säilitus ei eemalda kunagi voo uusimaid hetktõmmiseid ega selle praegust ankrut ning hargnemine, mis oma ajalugu kärbib, ei saa teise voo põrandat ära kasutada.

Kui poliitikat pole deklareeritud, kehtib serveri või plaani vaikimisi poliitika.

## Poliitika deklareerimine

```bash
rdc backup retention my-app
rdc backup retention preview my-app
rdc backup retention set my-app --keep-daily 7 --keep-weekly 4 --keep-monthly 6
rdc backup retention set my-app --stream <stream-id> --keep-last 3
rdc backup retention clear my-app
```

1. Loe kehtivat poliitikat ja selle päritolu käsuga `rdc backup retention my-app`.
2. Käivita `preview`, et näha, mida järgmine pühkimine kustutaks ja kui palju ruumi vabastaks. Midagi ei kustutata.
3. Käivita `set` vähemalt ühe reegliga. `set` asendab kõik reeglid, seega anna iga kord kogu poliitika, ja reegliteta `set` lükatakse tagasi.
4. Käivita `clear`, et naasta vaikimisi poliitikale. See ei tähenda kunagi „ära hoia midagi“ ega „hoia kõike“.

| Reegel | Hoiab |
|------|-------|
| `--keep-last <n>` | Kõige hilisemad hetktõmmised |
| `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly <n>` | Iga nii paljude perioodi uusimat hetktõmmist |
| `--keep-within <duration>` | Iga hetktõmmis voo uusimast selle ajavahemiku jooksul, näiteks `24h` |
| `--stream <id>` | Rakendab poliitika ühele voole |

Strateegia saab kanda oma hoidlate poliitikat: `rdc backup strategy set daily --retention last=7,daily=7,weekly=4,monthly=6` ja `--retention none` eemaldab selle. Kontrollid läbivaid hetktõmmiseid kaitstakse samuti, vaata [Kontrollimine ja parandamine](/et/docs/backup-restore-verify).

Üksik hetktõmmis kustutatakse käsuga `rdc backup snapshots delete my-app <snapshot-id>` ja andmed, mida kasutas ainult see, vabastab järgmine prügikoristus. Hargnemise hetktõmmisest keeldutakse selle rakenduse nime all, seega nimeta hargnemine, näiteks `my-app:test`. Kui hetktõmmise hoidlat konfiguratsioonis enam pole, kustutab hetktõmmise inimene terminalis ja trükib selle ID. Sama kehtib käsu `rdc backup purge --lineage <id>` kohta, kui rakendusest on alles ainult hargnemised.

## Viivitatud hävitamine

```bash
rdc backup immutability show
rdc backup immutability set 7
rdc backup undelete <snapshot-id>
```

`D` päeva (0 kuni 30) pikkuse aknaga ootavad hetktõmmise kustutamine, hoidla puhastamine (`rdc backup purge`) ja vähem säilitav säilitusmuudatus kõik `D` päeva ning neid saab selle ajani tagasi võtta käsuga `undelete` või `purge --cancel`. Kustutatud hetktõmmis taastub ootamise ajal edasi ning omanikku ja administraatoreid teavitatakse kohe. Muudatus, mis säilitab rohkem, rakendub kohe. Baidid eemaldatakse `D + 7` päeva pärast päringut.

Piirangud: akent jõustab kontoserver, mitte objektihoidla, seega see pole WORM-salvestus. See ei kaitse omaniku või administraatori eest, kes selle ära ootab, ega salvestuse enda kaotuse eest, kui sihtkoht on üks.

## Elav ja ootel salvestus

`rdc backup usage` teatab kaks näitajat. Elav on see, mida säilitatud hetktõmmised saavad taastada, ja ainult see läheb plaani kvooti. Ootel on salvestus, mida ükski säilitatud hetktõmmis enam ei nimeta, hoitud enne kustutamist 7-päevase armuajaga ja mitte tasustatud.

Ootel salvestus on piiratud kahekordse plaani kvoodiga. Üle piiri lükatakse voo, mis kinnitas vähem kui 60 minutit tagasi, uus üleslaadimine tagasi, kuni see tühjeneb, ja käivitus loetakse mööda läinud sihtmärgiks. Tunnis või aeglasemalt töötavat voogu ei lükata kunagi tagasi. `rdc backup reconcile --check` võrdleb salvestatud baitide pearaamatut hoidlaga ja väljub koodiga 1 erinevuse korral.

## Seotud

- [Varundamine ja taastamine](/et/docs/backup-restore)
- [Kärpimine](/et/docs/pruning)
- [Varunduse sihtkohad](/et/docs/backup-destinations)
