---
title: "Jälgimine: salvestuse tervis ja scrub"
description: "Loe salvestuse tervise aruannet kvoodi, jagatud ja tagasinõutava ruumi kohta ning kontrolli andmehoidla iganädalast terviklikkuse scrubi."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.2
language: et
sourceHash: "11b9b44331887555"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Jälgimine: salvestuse tervis ja scrub

Hoidla võtab kettaruumi ainult nende andmete jaoks, mida see hoiab, ja hargnemised jagavad muutmata andmeid oma lähtehoidlaga. Salvestuse tervise aruanne näitab, mida iga hoidla kogumile tegelikult maksab, ja iganädalane scrub tuvastab vaikse riknemise.

## Salvestuse tervise aruanne

```bash
rdc machine status server-1 --storage-health
```

| Veerg | Tähendus |
|---|---|
| Quota | Maksimaalne suurus, milleni hoidla võib kasvada |
| Allocated | Mida hoidla kogumis praegu hõivab |
| Unique | Andmed, mis kuuluvad ainult sellele hoidlale |
| Shared | Andmed, mida jagatakse hargnemiste ja teiste seotud hoidlatega |
| Reclaimable | Eraldatud ruum, mida enam ei kasutata; [`rdc repo trim`](/et/docs/repositories-storage#reclaim-space-with-trim) annab selle tagasi. `-`, kui pole haagitud |
| Discards | Kas hoidla sees vabanenud ruum läheb kogumisse tagasi |
| Divergence | Hoidla osa, mis on ainult sellele omane |
| Frag | Killustatuse näitaja; informatiivne |

Kvoot ja eraldus erinevad tahtlikult. 20 GB kvoodiga hoidla, mis salvestab 6 GB, maksab kogumile umbes 6 GB, seega võib kogukvoot ületada kogumi suuruse.

Tabeli all näitab kogumi kokkuvõte täituvust ja seda, kui palju ruumi varukoopiate hetktõmmised kinnitavad. Varukoopia töötamise ajal viitab selle hetktõmmis edasi jagatud andmetele, seega vabastavad kustutused ja trimmid vähem ruumi kuni tsükli lõpuni. Katkenud varukoopiate vananenud hetktõmmised eemaldatakse automaatselt või käsuga `rdc machine prune`. Teine kokkuvõte annab virtuaalse suuruse, unikaalsed andmed, jagatud andmed ja efektiivsuse. Efektiivsus ligi 100% on tavaline ühe lähtehoidla paljude hargnemiste puhul.

Skannimine võtab 5 kuni 15 sekundit.

### Killustatusest

Veerg Frag näitab andmebaaside ja konteinerite töökoormusel kõrget väärtust ega ennusta SSD-del lugemiskiirust. Defragmenteerimiskäsku tahtlikult pole: defragmenteerimine lõpetaks hargnemiste ja hetktõmmiste andmete jagamise ning võib kogumi kasutust paisutada.

## Iganädalane scrub

Iga masin käitab oma andmehoidla terviklikkuse scrubi iganädalaselt, pühapäeval kell 02:00 masina aja järgi, kuni tunnise juhusliku viivitusega, jõudeoleku I/O prioriteediga. Oota umbes 8 minutit 100 GB kohta SSD-l. Ajakava seadistatakse automaatselt, kui Rediacci agent paigaldatakse või seda uuendatakse.

Viimane tulemus ilmub kui `scrub_status` käsu `rdc machine status server-1 --system --output json` väljundis.

| Olek | Tähendus |
|---|---|
| `ok` | Viimane scrub ei leidnud vigu |
| `never_run` | Scrub on ajastatud, kuid pole veel käivitunud |
| `overdue` | Viimane scrub oli üle 14 päeva tagasi |
| `errors_found` | Kontrollsumma mittekattuvused; vaata `total_errors` ja `uncorrectable` |
| `failed` | Scrub väljus veaga |

Parandamatuid plokke ei saa parandada, sest ühe kettaga andmehoidla ei hoia teist koopiat. Taasta mõjutatud hoidla viimasest varukoopiast ([Varundamine ja taastamine](/et/docs/backup-restore)).

### Scrubi käivitamine kohe

Pärast voolukatkestust või kettamigratsiooni:

```bash
rdc term connect server-1 -c "sudo systemctl start rediacc-scrub.service"
```

Käsk lõpeb, kui scrub on valmis, ega väljasta tulemust. Loe tulemust väljalt `scrub_status`.

## Seotud

- [Jälgimine](/et/docs/monitoring)
- [Repositooriumid](/et/docs/repositories)
- [Piirangud](/et/docs/limits)
