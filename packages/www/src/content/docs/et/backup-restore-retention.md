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
sourceHash: "5ef695053596d4e2"
sourceCommit: "2b7e2262646f40d6290054e42390a0b76cbdde64"
---

# Varukoopiate säilitus ja salvestus

Server jõustab säilitust tükihoidla üle, seega kliendipoolset kärpimist pole vaja. Poliitika kuulub hoidla põlvnemisliinile: hoidla ja selle hargnemised jagavad ühte ajalugu ning nimele seatud poliitika katab kogu perekonna. Iga varundusvoogu (üks hoidla ühes masinas) kaitstakse ka eraldi, nii et säilitus ei eemalda kunagi voo uusimaid hetktõmmiseid ega selle praegust ankrut ning hargnemine, mis oma ajalugu kärbib, ei saa teise voo põrandat ära kasutada.

Kui poliitikat pole deklareeritud, kehtib serveri või paketi vaikimisi poliitika.

## Poliitika deklareerimine

```bash
rdc backup retention my-app
rdc backup retention preview my-app
rdc backup retention set my-app --keep-daily 7 --keep-weekly 4 --keep-monthly 6
rdc backup retention set my-app --stream <stream-id> --keep-last 3
rdc backup retention clear my-app
```

1. Loe kehtivat poliitikat ja selle päritolu käsuga `rdc backup retention my-app`. Ilma nimeta loetleb käsk ainult seatud poliitikad, kusjuures rakendus ja selle hargnemised on ühel real.
2. Käivita `preview`, et näha, mida järgmine pühkimine kustutaks ja kui palju ruumi vabastaks. Midagi ei kustutata.
3. Käivita `set` vähemalt ühe reegliga. `set` asendab kõik reeglid, seega anna iga kord kogu poliitika, ja reegliteta `set` lükatakse tagasi.
4. Käivita `clear`, et naasta vaikimisi poliitikale. See kehtib siis ja kustutab ka vanemaid varukoopiaid. Viivitatud hävitamise akna korral võib muudatus jõustuda hiljem.

| Reegel | Hoiab |
|------|-------|
| `--keep-last <n>` | Kõige hilisemad hetktõmmised |
| `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly <n>` | Iga nii paljude perioodi uusimat hetktõmmist |
| `--keep-within <duration>` | Iga hetktõmmis voo uusimast selle ajavahemiku jooksul, näiteks `24h` |
| `--stream <id>` | Rakendab poliitika ühele voole |

Strateegia saab kanda oma hoidlate poliitikat: `rdc backup strategy set daily --retention last=7,daily=7,weekly=4,monthly=6` ja `--retention none` eemaldab selle. Poliitika kehtib nende rakenduste kohta, mida strateegia ise katab. Ainult hargnemist kattev strateegia ei sea poliitikat, sest hargnemisel ja selle rakendusel on ühine ajalugu. Samal põhjusel eemaldab rakendusele seatud poliitika ka selle hargnemiste vanu varukoopiaid.

Kui sama rakendust katavad kaks erineva poliitikaga strateegiat, ei saadeta kumbagi poliitikat ja `rdc backup schedule` nimetab mõlemad strateegiad. Anna neile sama `--retention`, jäta rakendus ühest neist välja või sea käsuga `retention set` poliitika rakendusele endale. Juba kehtiv poliitika jääb seni kehtima ja `rdc backup retention clear my-app` taastab vaikimisi poliitika.

Kaitstakse ka kõige uuemaid kontrolli läbinud hetktõmmiseid, vaata [Kontrollimine ja parandamine](/et/docs/backup-restore-verify).

Üksik hetktõmmis kustutatakse käsuga `rdc backup snapshots delete my-app <snapshot-id>`. Andmed, mida kasutas ainult see, eemaldatakse 7 päeva pärast [kustutamise viivitust](#delayed-destruction). Hargnemise hetktõmmisest keeldutakse selle rakenduse nime all, seega nimeta hargnemine kujul `my-app:test`. Kui hetktõmmise hoidlat konfiguratsioonis enam pole, kustutab hetktõmmise inimene terminalis ja trükib selle ID.

## Pärast hoidla kustutamist

| Kustutatud | Selle pilvevarukoopiad |
|---------|-------------------|
| Rakendus, kui selle kustutab inimene, kes kinnitab selle pääsuvõtmega | Need jäävad nii, nagu on, kuni 7 päeva pärast seda, kui masin kettast loobub, või kuni [kustutamise viivituse](#delayed-destruction) lõpuni, kui see on hilisem. Seejärel hoitakse iga voo 3 uusimat 90 päeva ja siis need aeguvad |
| Rakendus, kui selle kustutab skript või tehisaru, või ilma selle kinnituseta | Need jäävad alles ja lähevad paketi kvooti, kuni inimene need kustutab |
| Rakendus, käsuga `rdc repo delete my-app --now --purge-backups` | Kõik kustutatakse, kui viivitus lõpeb, ka selle hargnemiste omad. Seda saab teha ainult inimene. Skriptis kustutatakse rakendus, selle varukoopiad jäävad alles ja käsk lõpeb veaga, mis näitab käsku, millega inimene need kustutab |
| Hargnemine | Need jäävad alles ja lähevad paketi kvooti, kuni inimene need kustutab või rakenduse säilituspoliitika need eemaldab |

Masin hoiab rakenduse ketast vähemalt 7 päeva, või `--now` korral üldse mitte.

Kustutatud hargnemise hetktõmmised on salvestatud koos rakenduse enda hetktõmmistega. Inimene kustutab need ükshaaval, nagu eespool kirjeldatud. `rdc backup purge my-app` kustutab need kõik koos, ühes rakenduse kõigi varukoopiatega, kui kustutamise viivitus lõpeb.

### Rakendus on juba kustutatud

Pärast kustutamist lipuga `--now` töötab `rdc backup purge my-app` endiselt. Pärast mis tahes muud kustutamist pole rakenduse nime enam konfiguratsioonis, seega kustutatakse selle varukoopiad ID järgi:

```bash
rdc backup purge --lineage <id>
```

1. Võta ID-ga käsk kustutamise väljundist või käivita `rdc backup purge my-app`, mis selle nimetab. Ka `rdc backup usage` loetleb ID-d.
2. Trüki ID veel kord, kui käsk seda küsib.
3. Et see enne viivituse lõppu tagasi võtta, käivita sama käsk lipuga `--cancel`.

Kui rakenduse hargnemised on veel konfiguratsioonis, kustutatakse ka nende varukoopiad, ja seda saab teha ainult inimene terminalis. Ilma varukoopiateta saab rakenduse siiski tagasi tuua käsuga `rdc repo undelete`, kuni selle masin ketast hoiab.

## Viivitatud hävitamine

```bash
rdc backup immutability show
rdc backup immutability set 7
rdc backup undelete <snapshot-id>
```

`D` päeva (0 kuni 30, vaikimisi 7) pikkuse aknaga ootavad hetktõmmise kustutamine, hoidla puhastamine (`rdc backup purge`) ja vähem säilitav säilitusmuudatus kõik `D` päeva ning neid saab selle ajani tagasi võtta käsuga `undelete` või `purge --cancel`. Kustutatud hetktõmmis taastub ootamise ajal edasi ning omanikku ja administraatoreid teavitatakse kohe. Muudatus, mis säilitab rohkem, rakendub kohe. Puhastamine kustutab andmed, kui aken lõpeb. Pärast hetktõmmise kustutamist või vähem säilitavat muudatust eemaldatakse andmed `D + 7` päeva pärast päringut.

Piirangud: akent jõustab kontoserver, mitte objektihoidla, seega see pole WORM-salvestus. See ei kaitse omaniku või administraatori eest, kes selle ära ootab, ega salvestuse enda kaotuse eest, kui sihtkoht on üks.

## Elav ja ootel salvestus

`rdc backup usage` teatab kaks näitajat. Elav on see, mida säilitatud hetktõmmised saavad taastada, ja ainult see läheb paketi kvooti. Ootel on salvestus, mida ükski säilitatud hetktõmmis enam ei nimeta, hoitud enne kustutamist 7-päevase armuajaga ja mitte tasustatud.

Ootel salvestus on piiratud kahekordse paketi kvoodiga. Üle piiri lükatakse voo, mis kinnitas vähem kui 60 minutit tagasi, uus üleslaadimine tagasi, kuni see tühjeneb, ja käivitus ei täida oma [kaitse-eesmärki](/et/docs/backup-restore-critical). Tunnis või aeglasemalt töötavat voogu ei lükata kunagi tagasi. `rdc backup reconcile --check` võrdleb salvestatud baitide pearaamatut hoidlaga ja väljub koodiga 1 erinevuse korral.

## Seotud

- [Varundamine ja taastamine](/et/docs/backup-restore)
- [Kärpimine](/et/docs/pruning)
- [Varunduse sihtkohad](/et/docs/backup-destinations)
