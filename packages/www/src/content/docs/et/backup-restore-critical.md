---
title: "Kriitilise taseme varukoopiad"
description: "Deklareeri kaitse sihtmärk hoidlale, mis võib kaotada minuteid, mitte päeva, külmuta rakendus konksuga ja häälesta lahtri suurus."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.6
language: et
sourceHash: "ee55e3ed023ec27a"
sourceCommit: "e74547261db50cfecb370f1611f0eb33b10900e4"
---

# Kriitilise taseme varukoopiad

Hoidla, mis võib kaotada minuteid, mitte päeva, deklareerib kaitse sihtmärgi. Hetktõmmised käivituvad siis lühikese taktiga, üles laaditakse ainult muutunud lahtrid ja konto jälgib sihtmärki.

## Sihtmärgi deklareerimine

```bash
rdc backup churn mail --samples 12 --interval 5m
rdc backup strategy set nightly-hot --repo-rpo mail=15m
rdc backup strategy set nightly-hot --rpo 15m
```

1. Mõõda, kui palju hoidla muutub, käsuga `rdc backup churn`. Tulemus annab prognoosi ja lahtri suuruse soovituse.
2. Deklareeri sihtmärk ühele hoidlale lipuga `--repo-rpo <repo>=<duration>` või kõigile strateegia kaetud hoidlatele lipuga `--rpo <duration>` (vähemalt `5m`, `none` kustutab selle).
3. Loe kuuhinna hinnangut, mille käsk prindib. Mõõtmiseta hoidlast keeldutakse, kuni on käivitatud `churn` või antud `--no-estimate`. `--dry-run` näitab muudatust seda kirjutamata.

Sihtmärk on kaoaken: aeg viimase muudatuse, mille taastamine tagasi toob, ja tõrke vahel, üleslaadimisaeg kaasa arvatud. Käivitus, mis lõpeb sihtmärgist hiljem, on möödalask ka siis, kui hetktõmmis õnnestub. `rdc machine health` näitab saavutatud näitajat sihtmärgi kõrval.

Muutumatu hoidla salvestab uue hetktõmmise asemel käivituse `unchanged`. Igal käivitusel on tähtaeg, seega rippuv käivitus tapetakse ja loetakse möödalaskuks. Ühe masina hoidlad jagavad ühte käivituspesa.

## Möödalasu hoiatused

Sihtmärgiga voog saadab oma hoiatuse, kui selle järgmine käivitus on hilinenud või kolm viimast käivitust jäid möödaläinuks, kõige rohkem kord 6 tunni jooksul voo kohta. Hoiatus nimetab sihtmärgi, saavutatud näitaja ja põhjuse. Tuvastus käib tunnis, seega võib hoiatus möödalaskust hilineda kuni tunni. Sihtmärgita voog jääb päevakokkuvõttesse.

## Varukoopiaeelne konks

Hoidla saab oma rakenduse külmutuse ümber vaikseks panna kahe valikulise Rediaccfile'i funktsiooniga.

```bash
backup_prepare() { docker exec db psql -c "CHECKPOINT"; }
backup_finish()  { :; }
```

Kuumal käivitusel töötab `backup_prepare`, failisüsteem külmutatakse ja `backup_finish` töötab alati pärast, ka ebaõnnestunud ettevalmistuse järel. Üleslaadimine algab alles siis, kui `backup_finish` tagastab, nii et rakendust ei hoita üleslaadimise ajal. Iga funktsioon aegub vaikimisi 30 sekundi pärast (kõige rohkem 300) ja tapetakse pärast seda. Hetktõmmis, mis konksu kasutas, salvestatakse kui `app-quiesced` ja ilma selleta kui `crash-consistent`. Külm käivitus ei kasuta konksu kunagi.

Konks on hoidla kood ja töötab ilma varukoopia mandaatideta. Konks, mis ebaõnnestub või aegub, salvestatakse ja teatatakse, ning lõpetamine, mis aegus, hoiatab kohe, sest rakendus võib endiselt olla vaikseks pandud.

## Lahtri suurus

Vaikelahter on 4 MiB. Väikeste hajusate kirjutustega hoidla, näiteks postisalv, laadib 1 MiB juures üles palju vähem baite, samas kui suured koondunud kirjutused väiksemast lahtrist midagi ei võida. `rdc backup churn` soovitab suuruse ja `--repo-cell-size mail=1M` rakendab selle käsul `strategy set`.

Lahtri suuruse muutmine külvab hoidla uuesti: iga lahter laaditakse uuesti üles, arvestatakse elavana, kuni säilitus vana ahela maha jätab, ja vanal ruudustikul olevad hargnemised lõpetavad dedubleerimise. Ajastatud käivitus ei muuda ruudustikku kunagi ise. Suurus, mis lõikaks tõmmise rohkem kui 262 144 lahtriks, lükatakse tagasi.

## Seotud

- [Säilitus ja salvestus](/et/docs/backup-restore-retention)
- [Ajastatud varukoopiad](/et/docs/backup-restore-schedules)
- [Kontrollimine ja parandamine](/et/docs/backup-restore-verify)
