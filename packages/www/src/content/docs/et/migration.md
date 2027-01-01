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
sourceHash: "4501bb7c04b05623"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Migratsioonijuhend

Olemasolev projekt, olgu see traditsioonilises serveris või arendusmasinas, liigub krüptitud hoidlasse kuues sammus: loo hoidla, laadi failid üles, paranda omand, lisa Rediaccfile, kohanda compose-fail ja käivita teenused. Eeltingimused on paigaldatud [rdc CLI](/et/docs/installation) ja masin, mis on läbinud [Masina ülesseadmise](/et/docs/setup).

Hoidlas on rakendus ja selle andmed. Lähteserveri operatsioonisüsteemi ei teisaldata.

## Kontrolli kõigepealt rakendust

`rdc repo import-check` kontrollib rakendust seal, kus see praegu töötab, ja valmistab ette selle kolimise. Käsk ainult loeb: ta ei muuda lähtemasinas midagi, ei paigalda sinna midagi ega käivita ühtegi sammu, mille ta välja kirjutab.

```bash
rdc machine add old-server --ip 192.0.2.10 --user admin
rdc repo import-check -m old-server --to server-1
```

Lähteks on Linuxi masin, mis võtab vastu konfiguratsiooni SSH-võtme. See ei vaja käsku `rdc machine setup`. Ilma `-m` liputa kontrollib käsk arvutit, milles ta töötab, ja `--path <dir>` kontrollib lähtekoodi puud.

Aruanne algab iga rakenduse kohta ühe reaga, kus on selle otsus:

| Otsus | Tähendus |
|---------|---------|
| valmis | Hoidla võtab compose-faili vastu sellisena, nagu see on |
| vajab muudatusi | Hoidla võtab selle vastu pärast loetletud muudatusi |
| vajab kõigepealt konteinerit | Rakendus töötab väljaspool konteinerit või selle lähtekoodis pole Dockerfile'i |
| praegusel kujul ei saa kolida | Hoidla keeldub seadest, mida rakendus kasutab, või rakendus töötab ainult Windowsis |
| teadmata | Midagi ei õnnestunud lugeda ja aruanne ütleb, mida |

Valmis või muudatusi vajav rakendus saab lisaks hoidla suuruse, Rediaccfile'i mustandi ja kolimise käsud õiges järjekorras. Aruanne nimetab saladused, kuid ei näita kunagi nende väärtusi. Lõpus on kirjas, mida ei kontrollitud. Lipuga `-o json` loeb sama aruannet AI-agent.

Andmebaasi ei tohi fail-faili haaval kopeerida ajal, mil see kirjutab. Sammud peatavad rakenduse kopeerimise ajaks ja käivitavad selle pärast uuesti.

Windowsi masinat ei saa kontrollida. Käsk ütleb seda ja trükib selle asemel kontrollnimekirja. Lipuga `--path` loeb ta lähtekoodi puu .NET-projekte ja ütleb, millised neist saavad töötada Linuxis.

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

Kasuta käsku `renet compose --`, mis on masinas töötava Rediacci agendi käsk, mitte kunagi `docker compose` ega `sudo docker`. Ümbris lisab hostivõrgu, teenusepõhised aadressid ja teenuste avastamise, millele hoidlad toetuvad, ning paljas `docker compose` lükatakse valideerimisel tagasi. `sudo` kaotab ka `DOCKER_HOST`, mis saadab konteinerid süsteemi deemonile. Elutsükli üksikasjad on lehel [Teenused](/et/docs/services).

## 5. Compose-faili kohandamine

Eemalda `ports:` vastendused ja `network_mode` ning ühenda teenused nime järgi. Üksikasjad ja enne-pärast näide on lehel [Compose-failide migreerimine](/et/docs/migration-compose).

## 6. Teenuste käivitamine

```bash
rdc repo up my-project
rdc machine status server-1 --containers
```

`repo up` haagib hoidla, käivitab selle Dockeri deemoni ja täidab Rediaccfile'ide `up()`. Teenuste automaatseks käivitamiseks pärast serveri taaskäivitust käivita `rdc repo admin autostart enable my-project`, mis salvestab serverisse võtme, nii et igaüks, kellel on juurõigused, saab hoidla haakida. Vaata [Automaatkäivitus alglaadimisel](/et/docs/services-autostart).

## Andmebaasid ja sõltuvused

Andmebaasiga projektide puhul, näiteks WordPress koos MariaDB-ga või API koos Redisega, lae failid üles, käivita `repo up`, et konteinerid loovad oma andmekataloogid, ja käivita seejärel omandi parandus. Juba andmeid sisaldav andmebaas peatatakse lähtemasinas enne selle failide kopeerimist või kolitakse selle enda tõmmisetööriistaga. Jäta `node_modules` üleslaadimisel vahele ja paigalda sõltuvused funktsioonis `up()`.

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
