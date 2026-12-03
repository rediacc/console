---
title: "Probleemide lahendamine: Docker"
description: "Paranda valel Dockeri deemonil töötavad konteinerid, võrguta konteinerid ja hoidla deemon, mis ebaõnnestub renet'i uuenduse järel."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.2
language: et
sourceHash: "5e8d35334da1d780"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# Probleemide lahendamine: Docker

Iga hoidla käitab oma Dockeri deemonit, mis on hostist ja teistest hoidlatest eraldatud. Enamik Dockeri üllatusi tuleb valele deemonile pöördumisest või sellest eraldatusest.

## Dockeri käsud kasutavad valet deemonit

Igal hoidlal on oma Dockeri deemon. Käivita Dockeri käsud hoidla kesta kaudu, mis valib õige deemoni:

```bash
rdc term connect my-app@server-1 -c "docker ps"
```

Konteinerid, mis ilmuvad hosti enda Dockeris, pärinevad tavaliselt Rediaccfile'is olevast käsust `sudo docker`. `sudo` kaotab keskkonna, mis valib hoidla deemoni, ja Rediacc blokeerib väljakutse. Eemalda `sudo`: Rediaccfile'i funktsioonid töötavad juba vajalike õigustega.

## `docker run` sees võrku pole

Hoidla kestas tavalise `docker run` käsuga käivitatud konteineril pole marsruutitavat võrku, nii et `apt update`, `pip install` ja `curl` ebaõnnestuvad DNS-i tõttu. See on tahtlik: hoidlad on üksteisest eraldatud ning teenused kasutavad hostivõrku käsu `renet compose` kaudu. Ühekordse konteineri jaoks lisa `--network host`:

```bash
docker run --rm --network host -it ubuntu bash
```

Tootmisteenuste jaoks kasuta Rediaccfile'i ([Teenused](/et/docs/services)).

## Deemon ebaõnnestub renet'i uuenduse järel

Hoidla Dockeri seadistus luuakse igal käivitamisel uuesti, seega migratsiooni pole vaja. Taaskäivita masinas deemoniteenus ja loe vea püsimisel päevikut:

```bash
sudo systemctl restart rediacc-docker-<network-id>
sudo journalctl -u rediacc-docker-<network-id> --no-pager -n 50
```

Võrgu ID on näha käsu `rdc repo status my-app@server-1` väljundis.

## Seotud

- [Probleemide lahendamine](/et/docs/troubleshooting)
- [Teenused](/et/docs/services)
