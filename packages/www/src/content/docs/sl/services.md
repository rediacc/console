---
title: Storitve
description: >-
  Uvedite in upravljajte storitve v vsebnikih z datoteko Rediaccfile: zagon,
  ustavitev, množične operacije in pravila compose, ki veljajo za vsako storitev.
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5
language: sl
sourceHash: "01421373905c026d"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Storitve

Storitve so vsebniki, ki jih poganja repozitorij. **Rediaccfile**, skript Bash znotraj repozitorija, določa, kako se zaženejo in ustavijo, `renet compose`, ukaz agenta Rediacc na stroju, pa jih poganja na lastnem demonu Docker repozitorija.

## Datoteka Rediaccfile

Datoteka Rediaccfile se imenuje `Rediaccfile` ali `rediaccfile` in je v korenu repozitorija ali v podmapi prve ravni. Skrite mape se preskočijo. Datoteka se naloži z ukazom source, zato si njene funkcije delijo eno lupino in vidijo izvoženo okolje.

| Funkcija | Kdaj teče | Ob napaki |
|---|---|---|
| `up()` | Repozitorij se zažene | Napaka v korenu ustavi vse. Napaka v podmapi se zabeleži, ostalo se nadaljuje |
| `down()` | Repozitorij se ustavi | Po najboljših močeh: poskusi se vsaka datoteka Rediaccfile |
| `health()` | Teče preverjanje stanja | Izhodna koda `0` v redu, `1` opozorilo, `2` napaka, `75` še se ogreva |
| `repair()` | `rdc repo repair` | Popravi, kar je sporočila lastna funkcija `health()` |

Vsaka funkcija je neobvezna. Najmanjša datoteka:

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

Uporabljajte `renet compose --` namesto `docker compose`: nastavi gostiteljsko omrežje, dodeli naslove IP in doda oznake, ki jih potrebuje posredniški strežnik, navaden `docker compose` pa je zavrnjen. Ne uporabljajte `sudo docker`: `sudo` zavrže `DOCKER_HOST` in Rediacc ga blokira.

### Vrstni red in razporeditev

`up` najprej zažene koren, nato podmape od A do Z. `down` obdela podmape od Z do A, nato koren. Neodvisne skupine storitev dobijo vsaka svojo podmapo z lastno datoteko Rediaccfile in datoteko compose.

### Okolje

| Spremenljivka | Opis |
|---|---|
| `REDIACC_WORKING_DIR` | Pot priklopa repozitorija |
| `REDIACC_REPOSITORY` | GUID repozitorija |
| `REDIACC_NETWORK_ID` | Identifikator izoliranega okolja repozitorija |
| `DOCKER_HOST` | Lastni demon Docker repozitorija |
| `{SERVICE}_IP` | Naslov vsake storitve, na primer `POSTGRES_IP` |

Stanje, popravila, časovne omejitve in vedenje ob zaustavitvi so opisani v [Življenjskem ciklu datoteke Rediaccfile](/sl/docs/services-lifecycle).

## Zagon in ustavitev

```bash
rdc repo up my-app
rdc repo down my-app
```

`repo up` po potrebi priklopi repozitorij, zažene njegov demon Docker, iz datotek compose izdela zemljevid storitev in zažene `up()` v vsaki datoteki Rediaccfile. Izpis nato navede poti posredniškega strežnika za vsako storitev, prilagojene domene pa se prikažejo kot glavni naslov URL.

| Zastavica | Velja za | Opis |
|---|---|---|
| `--no-start` | `up` | Priklopi in pripravi brez zagona `up()` |
| `--no-wait` | `up` | Ukaz se konča, ko se vsebniki zaženejo. Preverjanja stanja se dokončajo v ozadju |
| `--unmount` | `down` | Ustavi tudi demon Docker in odklopi repozitorij |
| `--skip-router-restart` | oboje | Ne osveži poti posredniškega strežnika |

Po `up()` se vsaka storitev HTTP preverja, dokler ne sprejema povezav, zato prva zahteva ne naleti na napako 502 posredniškega strežnika. Preverjanje po 15 sekundah odneha, `--no-wait` pa ga preskoči.

## Množične operacije

```bash
rdc repo up --all -m server-1
rdc repo down --all -m server-1
```

`down --all` ustavi tudi forke. `up --all` zažene forke samo z `--include-forks` in navede vsakega, ki ga izpusti, skupaj z ukazom, ki ga zažene.

| Zastavica | Opis |
|---|---|
| `--include-forks` | Samo `up`: zažene tudi forke |
| `--dry-run` | Pokaže, kaj bi se zgodilo |
| `--parallel` | Samo `up`: operacije izvaja vzporedno |
| `--concurrency <n>` | Samo `up`: največ hkratnih operacij (privzeto 3) |

## Skrivnosti v compose

Pravih poverilnic ne hranite v datotekah compose in `.env` v repozitoriju, ker jih forki podedujejo. [Skrivnosti repozitorija](/sl/docs/repositories-secrets) se vstavijo ob uvedbi in se ne kopirajo v forke.

## Povezane strani

- [Življenjski cikel datoteke Rediaccfile](/sl/docs/services-lifecycle): stanje, popravila, časovne omejitve
- [Pravice in zmožnosti](/sl/docs/services-privileges)
- [Omrežje storitev](/sl/docs/services-networking)
- [Samodejni zagon ob zagonu stroja](/sl/docs/services-autostart)
- [Omrežje](/sl/docs/networking) in [CLI in agent na strežniku](/sl/docs/cli-and-server-agent)
