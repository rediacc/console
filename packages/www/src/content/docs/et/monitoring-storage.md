---
title: "Jälgimine: salvestuse tervis ja scrub"
description: "Loe salvestuse tervise aruannet kvoodi, jagatud ja tagasinõutava ruumi kohta ning kontrolli iganädalast BTRFS-i scrubi."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.2
language: et
sourceHash: "6f258ffac35d97e0"
sourceCommit: "92cd063828100d40fd8f3e78ee886fecc8e2905b"
---

# Jälgimine: salvestuse tervis ja scrub

Hoidlad on hõredad BTRFS-i tõmmised ja hargnemised jagavad plokke oma lähtehoidlaga. Salvestuse tervise aruanne näitab, mida iga hoidla kogumile tegelikult maksab, ja iganädalane scrub tuvastab vaikse riknemise.

## Salvestuse tervise aruanne

```bash
rdc machine status server-1 --storage-health
```

| Veerg | Tähendus |
|---|---|
| Quota | Maksimaalne suurus, milleni hoidla võib kasvada |
| Allocated | Mida tõmmis kogumis praegu hõivab |
| Unique | Andmed, mis kuuluvad ainult sellele hoidlale |
| Shared | Plokid, mida taaskasutatakse teiste hoidlatega reflinkide kaudu |
| Reclaimable | Eraldatud ruum, mida enam ei kasutata; [`rdc repo trim`](/et/docs/repositories-storage#reclaim-space-with-trim) annab selle tagasi. `-`, kui pole haagitud |
| Discards | Kas krüptitud köide laseb discardid läbi |
| Divergence | Tõmmise osa, mis on sellele hoidlale unikaalne |
| Frag | Ulatusi GB kohta; informatiivne |

Kvoot ja eraldus erinevad tahtlikult. 20 GB kvoodiga hoidla, mis salvestab 6 GB, maksab kogumile umbes 6 GB, seega võib kogukvoot ületada kogumi suuruse.

Tabeli all näitab kogumi kokkuvõte täituvust ja seda, kui palju ruumi varukoopiate hetktõmmised kinnitavad. Varukoopia töötamise ajal viitab selle hetktõmmis edasi jagatud plokkidele, seega vabastavad kustutused ja trimmid vähem ruumi kuni tsükli lõpuni. Katkenud varukoopiate vananenud hetktõmmised eemaldatakse automaatselt või käsuga `rdc machine prune`. Teine kokkuvõte annab virtuaalse suuruse, unikaalsed andmed, jagatud andmed ja efektiivsuse. Efektiivsus ligi 100% on tavaline ühe lähtehoidla paljude hargnemiste puhul.

Skannimine võtab 5 kuni 15 sekundit.

### Killustatusest

Veerg Frag loendab kirjutamisel kopeeriva tõmmise ulatusi, seega näitab see andmebaaside ja konteinerite töökoormusel kõrget väärtust ega ennusta SSD-del lugemiskiirust. Defragmenteerimiskäsku tahtlikult pole: defragmenteerimine lõpetab hargnemiste ja hetktõmmiste jagamise ning võib kogumi kasutust paisutada. Vaata [võrdlustesti](/et/blog/i-benchmarked-btrfs-fragmentation).

## Iganädalane scrub

Iga masin käitab BTRFS-i scrubi iganädalaselt, pühapäeval kell 02:00 masina aja järgi, kuni tunnise juhusliku viivitusega, jõudeoleku I/O prioriteediga. Oota umbes 8 minutit 100 GB kohta SSD-l. Taimer paigaldatakse automaatselt pärast renet'i uuendust.

Viimane tulemus ilmub kui `scrub_status` käsu `rdc machine status server-1 --system --output json` väljundis.

| Olek | Tähendus |
|---|---|
| `ok` | Viimane scrub ei leidnud vigu |
| `never_run` | Taimer paigaldati just |
| `overdue` | Viimane scrub oli üle 14 päeva tagasi |
| `errors_found` | Kontrollsumma mittekattuvused; vaata `total_errors` ja `uncorrectable` |
| `failed` | Scrub väljus veaga |

Parandamatuid plokke ei saa parandada, sest ühe kettaga BTRFS ei hoia teist koopiat. Taasta mõjutatud hoidla viimasest varukoopiast ([Varundamine ja taastamine](/et/docs/backup-restore)).

### Scrubi käivitamine kohe

Pärast voolukatkestust või kettamigratsiooni:

```bash
rdc term connect server-1 -c "sudo renet maintenance scrub --datastore /mnt/rediacc"
```

## Seotud

- [Jälgimine](/et/docs/monitoring)
- [Repositooriumid](/et/docs/repositories)
- [Piirangud](/et/docs/limits)
