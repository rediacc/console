---
title: "Probleemide lahendamine: Docker"
description: "Paranda valel Dockeri deemonil töötavad konteinerid, võrguta konteinerid ja hoidla deemon, mis ebaõnnestub Rediacci agendi uuenduse järel."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.2
language: et
sourceHash: "baaa161ad9ff5978"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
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

Hoidla kestas tavalise `docker run` käsuga käivitatud konteineril pole marsruutitavat võrku, nii et `apt update`, `pip install` ja `curl` ebaõnnestuvad DNS-i tõttu. See on tahtlik: hoidlad on üksteisest eraldatud ning käsuga `renet compose` käivitatud teenused saavad oma aadressid. Ühekordse konteineri jaoks lisa `--network host`:

```bash
docker run --rm --network host -it ubuntu bash
```

Tootmisteenuste jaoks kasuta Rediaccfile'i ([Teenused](/et/docs/services)).

## Deemon ebaõnnestub Rediacci agendi uuenduse järel

Hoidla Dockeri seadistus ehitatakse igal käivitamisel uuesti, seega migratsiooni pole vaja. Taaskäivita hoidlate deemonid paigaldatud versiooniga, üks hoidla korraga. See taaskäivitab iga hoidla konteinerid:

```bash
rdc machine restart-services server-1 --include-docker
```

Kui mõni hoidla ikka ebaõnnestub, peata ja käivita see ning loe seejärel masina leide:

```bash
rdc repo down my-app -m server-1
rdc repo up my-app -m server-1
rdc machine health server-1
```

## Seotud

- [Probleemide lahendamine](/et/docs/troubleshooting)
- [Teenused](/et/docs/services)
