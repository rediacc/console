---
title: Teenused
description: >-
  Juuruta ja halda konteineriseeritud teenuseid Rediaccfile'iga: käivitamine,
  peatamine, hulgitoimingud ja compose'i reeglid, mida iga teenus järgib.
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5
language: et
sourceHash: "01421373905c026d"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Teenused

Teenused on konteinerid, mida hoidla käitab. **Rediaccfile**, hoidla sees olev Bashi skript, määrab, kuidas need käivituvad ja peatuvad, ning `renet compose`, masinas töötava Rediacci agendi käsk, käivitab need hoidla enda Dockeri deemonis.

## Rediaccfile

Rediaccfile'i nimi on `Rediaccfile` või `rediaccfile` ja see asub hoidla juurkataloogis või esimese taseme alamkataloogis. Peidetud kataloogid jäetakse vahele. Fail loetakse allikana, seega jagavad selle funktsioonid ühte kesta ja näevad eksporditud keskkonda.

| Funktsioon | Käivitub, kui | Tõrke korral |
|---|---|---|
| `up()` | Hoidla käivitub | Tõrge juurkataloogis peatab kõik. Tõrge alamkataloogis logitakse ja ülejäänud jätkavad |
| `down()` | Hoidla peatub | Parima pingutuse alusel: iga Rediaccfile'i proovitakse |
| `health()` | Tervisekontroll käivitub | Väljumine `0` korras, `1` hoiatus, `2` viga, `75` alles soojeneb |
| `repair()` | `rdc repo repair` | Parandab selle, mida selle enda `health()` teatas |

Iga funktsioon on valikuline. Minimaalne fail:

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

Kasuta `renet compose --` mitte `docker compose`: see rakendab hostivõrgu, määrab IP-d ja lisab sildid, mida proksi vajab, ning tavaline `docker compose` lükatakse tagasi. Ära kasuta `sudo docker`: `sudo` kaotab `DOCKER_HOST` ja Rediacc blokeerib selle.

### Järjekord ja paigutus

`up` käivitab esmalt juurkataloogi, seejärel alamkataloogid A-st Z-ni. `down` käivitab alamkataloogid Z-st A-ni, seejärel juurkataloogi. Sõltumatud teenuserühmad saavad igaüks alamkataloogi oma Rediaccfile'i ja compose-failiga.

### Keskkond

| Muutuja | Kirjeldus |
|---|---|
| `REDIACC_WORKING_DIR` | Hoidla haakepunkti tee |
| `REDIACC_REPOSITORY` | Hoidla GUID |
| `REDIACC_NETWORK_ID` | Hoidla eraldatud keskkonna identifikaator |
| `DOCKER_HOST` | Hoidla enda Dockeri deemon |
| `{SERVICE}_IP` | Iga teenuse aadress, näiteks `POSTGRES_IP` |

Tervis, parandus, ajalõpud ja seiskamiskäitumine on lehel [Rediaccfile'i elutsükkel](/et/docs/services-lifecycle).

## Käivitamine ja peatamine

```bash
rdc repo up my-app
rdc repo down my-app
```

`repo up` haagib hoidla vajaduse korral, käivitab selle Dockeri deemoni, genereerib compose-failidest teenusekaardi ja käivitab `up()` igas Rediaccfile'is. Väljund loetleb seejärel iga teenuse proksi marsruudid ning kohandatud domeenid ilmuvad esmase URL-ina.

| Lipp | Kehtib | Kirjeldus |
|---|---|---|
| `--no-start` | `up` | Haagi ja valmista ette ilma `up()` käivitamata |
| `--no-wait` | `up` | Tagasta, kui konteinerid on käivitunud. Tervisekontrollid lõpevad taustal |
| `--unmount` | `down` | Peata ka Dockeri deemon ja haagi hoidla lahti |
| `--skip-router-restart` | mõlemad | Ära värskenda proksi marsruute |

Pärast `up()` sondeeritakse iga HTTP-teenust, kuni see ühendusi vastu võtab, nii et esimene päring ei puutu kokku proksi 502-ga. Sond loobub 15 sekundi pärast ja `--no-wait` jätab selle vahele.

## Hulgitoimingud

```bash
rdc repo up --all -m server-1
rdc repo down --all -m server-1
```

`down --all` peatab ka hargnemised. `up --all` käivitab hargnemised ainult lipuga `--include-forks` ja nimetab iga väljajäetu koos käsuga, mis selle käivitab.

| Lipp | Kirjeldus |
|---|---|
| `--include-forks` | Ainult `up`: käivita ka hargnemised |
| `--dry-run` | Näita, mis juhtuks |
| `--parallel` | Ainult `up`: käivita toimingud paralleelselt |
| `--concurrency <n>` | Ainult `up`: samaaegsete toimingute maksimum (vaikimisi 3) |

## Saladused compose'is

Hoia päris mandaadid compose-failidest ja hoidla `.env` failidest väljas, sest hargnemised pärivad need. [Hoidla saladused](/et/docs/repositories-secrets) süstitakse juurutamisel ja neid ei kopeerita hargnemistesse.

## Seotud

- [Rediaccfile'i elutsükkel](/et/docs/services-lifecycle): tervis, parandus, ajalõpud
- [Õigused ja võimekused](/et/docs/services-privileges)
- [Teenuste võrgundus](/et/docs/services-networking)
- [Automaatkäivitus alglaadimisel](/et/docs/services-autostart)
- [Võrgundus](/et/docs/networking) ja [CLI ja serveriagent](/et/docs/cli-and-server-agent)
