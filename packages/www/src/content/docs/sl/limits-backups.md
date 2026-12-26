---
title: Omejitve in kvota varnostnih kopij
description: Omejitve sočasnosti, hrambe in kvote prostora za varnostne kopije Rediacc.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.2
language: sl
sourceHash: "d244d01bbed443e3"
---

# Omejitve in kvota varnostnih kopij

Varnostne kopije omejujejo pravila sočasnosti, pravila hrambe in kvota shrambe za naročnino.

## Omejitve

| Omejitev | Vrednost |
|---|---|
| Posnetki stanja na repozitorij | Edina omejitev je kvota shrambe. Vsak posnetek stanja se obnovi neodvisno |
| Sočasni posnetki stanja enega repozitorija | 1. Drugi zagon se preskoči in ne uvrsti v čakalno vrsto. Zaženite ga znova pozneje |
| Sočasni hladni posnetki stanja | 1 na shrambo podatkov. Drugi `rdc backup snapshot --cold` je takoj zavrnjen in ne ustavi ničesar |
| Pogostost varnostnih kopij | Ni najmanjšega intervala. Hitrost nalaganja omejite z `rdc backup strategy set <name> --bwlimit "6M"` |
| Varnostna kopija med stroji | Podprta. Cilj potrebuje dovolj prostora v shrambi podatkov |

## Hramba

Hrambo določite z `rdc backup retention set` in zastavicami `--keep-last`, `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly` ali `--keep-within`. Hramba se uveljavlja na strežniku. Pravila si vnaprej oglejte z `rdc backup retention preview`. `rdc backup retention clear` pravila odstrani, nato spet velja privzeta vrednost paketa ali strežnika. Vsak paket ima za te vrednosti svojo zgornjo mejo.

## Kvota shrambe

Posnetki stanja gredo v gostovano shrambo kosov. Poraba se za vsako naročnino meri v **fizičnih edinstvenih shranjenih bajtih**, torej v tem, kar ostane po deduplikaciji. Podatki, ki si jih delijo posnetki stanja ali repozitoriji v isti družini forkov, se štejejo enkrat. Kvota za posamezni paket je na [strani s cenami](/sl/pricing). Za posamezno naročnino lahko velja drugačna kvota, zato preverite dejansko vrednost:

```bash
rdc backup usage
```

Registrirani (brezplačni) uporabniški računi nimajo gostovane shrambe in varnostne kopije shranjujejo v lastno shrambo S3.

Kvota se preveri, preden se podatki prenesejo. Posnetek stanja, ki bi jo presegel, je zavrnjen, ko stroj zahteva nalaganje. Nalaganje, ki kvoto natanko zapolni, je dovoljeno, en bajt več pa je zavrnjen. Nalaganja, ki še potekajo, se štejejo kot porabljena. Ob preseženi kvoti se nikoli nič ne izbriše: nova nalaganja se ustavijo, obstoječi posnetki stanja pa ostanejo.

## Ko naročnina poteče

Shramba varnostnih kopij postane samo za branje. Obstoječi posnetki stanja ostanejo berljivi, novih pa ni mogoče naložiti. Ko se plačljivi paket konča in uporabniški račun preide na paket Free, se podatki hranijo najmanj **30 dni** in se nato izbrišejo. Ko naročnina poteče brez tega prehoda, se podatki hranijo **60 dni**. Sama začasna ustavitev ne izbriše ničesar. Vračilo plačila pri naročnini izbris začasno ustavi.

Kopije med stroji, narejene z `rdc repo push`, te kvote ne porabljajo. Shranijo se v ciljno shrambo podatkov, omejuje pa jih njen prosti prostor.

## Povezane strani

- [Cilji varnostnih kopij](/sl/docs/backup-destinations)
- [Varnostno kopiranje in obnovitev](/sl/docs/backup-restore)
- [Omejitve in kvote](/sl/docs/limits)
