---
title: "Hoidla ressursipiirangud"
description: "Piira hoidla mälu, protsessorit, ketta I/O-d ja protsesside arvu ning anna sellele RAM-köide."
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: et
sourceHash: "80b5e823cf4a4121"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# Hoidla ressursipiirangud

Hoidlal pole vaikimisi mälu-, protsessori- ega I/O-piirangut, seega võib üks hõivatud hoidla võtta ressursse hostilt ja kõigilt teistelt sellel olevatelt hoidlatelt. Piirang kitsendab hoidlat tervikuna: selle konteinereid, selle Rediaccfile'i funktsioone `up()` ja `down()` ning selle RAM-köidet.

## Piirangute seadmine

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| Lipp | Tähendus |
|---|---|
| `--memory-max` | Mälupiir (`10G`). Piiril tapab OOM ühe hoidla konteineri ja midagi väljaspool hoidlat ei tapeta |
| `--memory-high` | Piirist madalam aeglustuspunkt, millest kõrgemal mälu tagasi nõutakse jõulisemalt |
| `--cpu-max` | Protsessoripiir tuumades (`4`, `2.5`) või protsendina (`250%`) |
| `--io-max` | Kettapiir: mis tahes alamhulk väärtustest `rbps=`, `wbps=` (baiti sekundis), `riops=`, `wiops=` (toimingut sekundis) |
| `--pids-max` | Protsesside piir |
| `--ram-volume` | RAM-köite suurus (vt allpool) |
| `--clear-limits` | Eemalda kõik piirangud ja RAM-köide |
| `--force` | Luba mälupiir, mis on hoidla praegusest kasutusest madalam |

- Väärtus `max` eemaldab ühe piirangu, näiteks `--memory-max max` või `--io-max wbps=max`.
- Muudatus rakendub töötavale hoidlale ilma taaskäivituseta.
- Piiri saavutamisel tapetakse ainult konteiner, mis hoiab suurimat protsessi. Teised konteinerid ja kõik muud hoidlad töötavad edasi.
- `rdc machine status` näitab mälukasutust piiri vastu, OOM-tapmisi ja RAM-köidet ning nimetab iga hoidla, millel pole mälupiiri.

## Kes saab piiranguid muuta

Hoidla konteinerid, Rediaccfile ja terminaliseansid ei saa selle piiranguid lugeda ega muuta. Tehisintellekti agent, mis muudab grand-hoidla piiranguid, vajab `REDIACC_ALLOW_GRAND_REPO`, nagu teeõiguse puhul. Hargnemine ei vaja midagi.

Hargnemine pärib oma lähtehoidla piirangud ja RAM-köite, seega ei tööta piiratud hoidla hargnemine kunagi piiranguta.

## RAM-köide

`--ram-volume 8G` annab hoidlale RAM-ketta kaustas `.ram` selle haakepunkti sees. Konteinerid seovad selle sees oleva tee nagu mis tahes hoidlatee, näiteks `./.ram/data:/var/lib/data`.

Selle lehed lähevad mälupiiri arvestusse, seega peab piir jääma vähemalt 1 GB köite suurusest kõrgemale. `--memory-max 10G --ram-volume 8G` on lubatud ja `--memory-max 8G --ram-volume 8G` lükatakse tagasi.

| Sündmus | Mis kaob |
|---|---|
| `repo down --unmount`, planeeritud taaskäivitus | Kõik, mida `down()` ei salvesta |
| Krahh, voolukatkestus, planeerimata taaskäivitus | Kõik alates viimasest `down()`-ist |
| Varukoopia või hargnemine | Köide ei kuulu tõmmisesse. Hargnemise `up()` taastab lähtehoidla viimasest salvestusest |

Kuni köide on haagitud, saavad `up()` ja `down()` muutuja `REDIACC_RAM_DIR`. Muster: funktsioonis `up()` taasta salvestatud andmed kataloogi `$REDIACC_RAM_DIR` ainult siis, kui `$REDIACC_RAM_DIR/.restored` puudub, ja loo see marker. Funktsioonis `down()` peata teenused ja kopeeri seejärel andmed hoidlas olevasse salvestuskataloogi.

## Hargnemise väljuv liiklus

`--egress <policy>` seab, mida hargnemine võrgus kätte saab: `none`, `registry`, `open` või komadega eraldatud hostiloend. `--egress-shells bound|exempt` valib, kas terminali ja VS Code'i kestad järgivad seda poliitikat.

## Seotud

- [Hoidlad](/et/docs/repositories)
- [Salvestus ja suuruse määramine](/et/docs/repositories-storage)
- [Teenused](/et/docs/services)
