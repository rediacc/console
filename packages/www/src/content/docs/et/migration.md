---
title: "Migratsioonijuhend"
description: "Vii olemasolev projekt koos failide, Dockeri teenuste ja andmebaasidega krüptitud Rediacci hoidlasse."
category: "Guides"
tags:
  - migration
  - repositories
subcategory: data-protection
order: 11
language: et
sourceHash: "5e57054e217a547b"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Migratsioonijuhend

Olemasolev projekt, olgu see traditsioonilises serveris või arendusmasinas, liigub krüptitud hoidlasse kuues sammus: loo hoidla, laadi failid üles, paranda omand, lisa Rediaccfile, kohanda compose-fail ja käivita teenused. Eeltingimused on paigaldatud [rdc CLI](/et/docs/installation) ja masin, mis on läbinud [Masina ülesseadmise](/et/docs/setup).

## 1. Hoidla loomine

Määra suurus projekti pluss Dockeri tõmmiste ja konteinerite andmete jaoks.

```bash
rdc repo create my-project -m server-1 --size 20G
```

Peatatud hoidlat saab suurendada käsuga `rdc repo resize` ja töötavat käsuga `rdc repo expand`.

## 2. Failide üleslaadimine

Haagi hoidla teenuseid käivitamata, tee ülekande eelvaade ja lae seejärel üles.

```bash
rdc repo up my-project --no-start
rdc repo sync upload my-project --local ./my-project --dry-run
rdc repo sync upload my-project --local ./my-project
```

Hilisemad sünkroonimised, mis peavad kohaliku kataloogiga täpselt ühtima, lisavad `--mirror`, mis kustutab kaugfailid, mida kohapeal pole. Käivita see esmalt lipuga `--dry-run`. Rohkem valikuid on lehel [Tööriistad](/et/docs/tools).

## 3. Faili omandi parandamine

Üleslaaditud failid kannavad kohaliku kasutaja omandit. Hoidla failidel on üks ühine omanik, nii et VS Code, terminalid ja tööriistad saavad kõik sama ligipääsu. See käsk rakendab selle:

```bash
rdc repo admin ownership my-project
```

Kui Dockeri konteinerid on olemas, tuvastab käsk nende kirjutatavad andmekataloogid ja jätab need vahele, sest teenused nagu MariaDB või Nextcloud omavad oma faile oma kasutajate all.

- Käivita see pärast üleslaadimist.
- Käivita see uuesti pärast esimest `repo up`, kui andmekataloogid tuleks välja jätta. Enne konteinerite käivitumist ei jäeta midagi välja ja konteinerid loovad oma andmed esimesel käivitamisel uuesti.
- `--uid <uid>` valib päritud failidele teise omaniku. Uute hoidlate puhul jäta vaikeväärtus.

## 4. Rediaccfile'i lisamine

Projekti juurkataloogi `Rediaccfile` määrab, kuidas teenused käivituvad ja peatuvad.

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

Kasuta `renet compose --`, mitte kunagi `docker compose` ega `sudo docker`. Ümbris lisab hostivõrgu, teenusepõhised aadressid ja teenuste avastamise, millele hoidlad toetuvad, ning paljas `docker compose` lükatakse valideerimisel tagasi. `sudo` kaotab ka `DOCKER_HOST`, mis saadab konteinerid süsteemi deemonile. Elutsükli üksikasjad on lehel [Teenused](/et/docs/services).

## 5. Compose-faili kohandamine

Eemalda `ports:` vastendused ja `network_mode` ning ühenda teenused nime järgi. Üksikasjad ja enne-pärast näide on lehel [Compose-failide migreerimine](/et/docs/migration-compose).

## 6. Teenuste käivitamine

```bash
rdc repo up my-project
rdc machine status server-1 --containers
```

`repo up` haagib hoidla, käivitab selle Dockeri deemoni ja täidab Rediaccfile'ide `up()`. Teenuste automaatseks käivitamiseks pärast serveri taaskäivitust käivita `rdc repo admin autostart enable my-project`, mis salvestab serverisse võtme, nii et igaüks, kellel on juurõigused, saab hoidla haakida. Vaata [Teenused](/et/docs/services-autostart).

## Andmebaasid ja sõltuvused

Andmebaasiga projektide puhul, näiteks WordPress koos MariaDB-ga või API koos Redisega, lae failid üles, käivita `repo up`, et konteinerid loovad oma andmekataloogid, ja käivita seejärel omandi parandus. Jäta `node_modules` üleslaadimisel vahele ja paigalda sõltuvused funktsioonis `up()`.

## Probleemide lahendamine

| Sümptom | Parandus |
|---------|-----|
| Luba keelatud pärast üleslaadimist | Käivita `rdc repo admin ownership my-project` |
| Konteiner lakkas pärast omandi parandust töötamast | Peata käsuga `rdc repo down`, kustuta selle konteineri andmekataloog ja käivita `rdc repo up`; konteiner loob selle uuesti |
| Konteiner ei käivitu | Loe `rdc repo logs my-project -c <container>` ja kinnita, et teenus käivitati käsuga `renet compose` |

## Seotud

- [Compose-failide migreerimine](/et/docs/migration-compose)
- [Teenused](/et/docs/services)
- [Rediacci reeglid](/et/docs/rules-of-rediacc)
- [Varundamine ja taastamine](/et/docs/backup-restore)
