---
title: "Sissekannete liitmine ja puhastamine"
description: "Liida üks hargnemine või sissekanne teise ilma töötavat hoidlat muutmata, seejärel kogu kättesaamatud sissekanded ja kontrolli viiteid."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.1
language: et
sourceHash: "825a40ffd0b50bf9"
sourceCommit: "87a3d0cb9f85285dcb8ea5bdebfe149e17b06002"
---

# Sissekannete liitmine ja puhastamine

`rdc repo merge` toob lähtesissekande või hargnemise sihtmärgiks olevasse töötavasse hargnemisse. Tulemus ehitatakse koopias ja vahetatakse sisse, nii et katkenud liitmine jätab algse sihtmärgi puutumata. `rdc repo gc` ja `rdc repo admin fsck` hoiavad sissekannete hoidla korras. Sissekannete ja harude mudeli kohta vaata [Git-laadne hargnemine](/et/docs/repo-branching).

## Liitmine

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --force
rdc repo merge my-app:feature --from my-app:hotfix --resolve theirs
```

| Valik | Kirjeldus |
|---|---|
| `--from <source>` | Lähtesissekanne või hargnemine. Kohustuslik |
| `--force` | Peata haagitud või töötav sihtmärk esmalt, seejärel liida. Ilma selleta sellisest sihtmärgist keeldutakse |
| `--resolve <ours\|theirs>` | Failipõhine kolmepoolne liitmine. Mõlemal poolel muudetud failid jätavad sihtmärgi versiooni (`ours`) või võtavad lähte oma (`theirs`) |
| `--base <guid>` | Kolmepoolse liitmise ühine eelkäija. Vaikimisi lähtesissekande vanem või sihtmärgi praegune sissekanne |

Ilma lipuga `--resolve` võtab liitmine kogu lähtetõmmise, nii et sihtmärgist saab lähtetõmmis. Lipuga `--resolve` võetakse ainult ühel poolel muudetud failid selle poole pealt ning mõlemal poolel muudetud failid järgivad lippu. Konfliktsed teed raporteeritakse:

```
Merged my-app:hotfix into my-app:feature (three-way); 1 conflict(s) resolved --theirs: [config/app.yaml]
```

Lahendus töötab tervete failidega. See ei loo reapõhiseid tükke ega konfliktimärke.

## Kättesaamatute sissekannete kogumine

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

Sissekanne on kättesaadav, kui haru ots või `HEAD` viib selleni läbi vanemaahela. `gc` loetleb masinas sissekanded, milleni ükski viide ei jõua, ja kustutab need ainult lipuga `--apply`. Haagitud sissekannet või töötavat hargnemist ei koguta kunagi. Samuti ei koguta andmeid, mille promote on asendanud: `gc` loetleb need `pre-promote-` kirjed eraldi ja `rdc repo delete <name>:pre-promote-<date>` kustutab kirje, mida enam ei vajata. Kirjuta alati ka koolonile järgnev osa: ilma selleta tähendab nimi rakendust ennast. Käsk lükatakse siis tagasi seni, kuni konfiguratsioonis on rakenduse hargnemine, vastasel juhul kustutab see rakenduse.

## Viidete kontrollimine

```bash
rdc repo admin fsck -m server-1
```

`fsck` on ainult lugemiseks. See raporteerib rippuvad viited (haru või `HEAD`, mis osutab sissekandele, mida masinas pole) ja orvusissekanded (sissekanded, milleni ükski viide ei jõua). Orvusissekannete kustutamiseks vaata kõigepealt käsu `rdc repo gc -m server-1` eelvaadet ja alles siis lisa `--apply`.

## Seotud

- [Git-laadne hargnemine](/et/docs/repo-branching)
- [rdc repo diff](/et/docs/repo-diff)
