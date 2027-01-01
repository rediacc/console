---
title: Usluge
description: >-
  Postavite usluge u spremnicima i upravljajte njima pomoću datoteke Rediaccfile:
  pokretanje, zaustavljanje, skupne operacije i Compose pravila koja slijedi
  svaka usluga.
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5
language: hr
sourceHash: "01421373905c026d"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Usluge

Usluge su spremnici koje repozitorij pokreće. Datoteka **Rediaccfile**, Bash skripta unutar repozitorija, određuje kako se pokreću i zaustavljaju, a `renet compose`, naredba Rediacc agenta na stroju, pokreće ih na vlastitom Docker daemonu repozitorija.

## Datoteka Rediaccfile

Datoteka Rediaccfile zove se `Rediaccfile` ili `rediaccfile` i nalazi se u korijenu repozitorija ili u poddirektoriju prve razine. Skriveni direktoriji preskaču se. Datoteka se učitava naredbom source, pa njezine funkcije dijele jednu ljusku i vide izvezeno okruženje.

| Funkcija | Izvodi se kad | U slučaju neuspjeha |
|---|---|---|
| `up()` | Repozitorij se pokreće | Neuspjeh u korijenu zaustavlja sve. Neuspjeh u poddirektoriju bilježi se, a ostali se nastavljaju |
| `down()` | Repozitorij se zaustavlja | Koliko je moguće: pokušava se svaka datoteka Rediaccfile |
| `health()` | Izvodi se provjera ispravnosti | Izlazni kod `0` u redu, `1` upozorenje, `2` pogreška, `75` usluga se još pokreće |
| `repair()` | `rdc repo repair` | Popravlja ono što je prijavila njezina vlastita funkcija `health()` |

Svaka je funkcija neobavezna. Najmanja datoteka:

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

Koristite `renet compose --` umjesto `docker compose`: primjenjuje umrežavanje hosta, dodjeljuje IP adrese i dodaje oznake potrebne proxyju, a običan `docker compose` odbija se. Ne koristite `sudo docker`: `sudo` odbacuje `DOCKER_HOST`, a Rediacc ga blokira.

### Redoslijed i raspored

`up` najprije izvodi korijen, a zatim poddirektorije od A do Z. `down` izvodi poddirektorije od Z do A, a zatim korijen. Svaka neovisna skupina usluga dobiva svoj poddirektorij s vlastitom datotekom Rediaccfile i Compose datotekom.

### Okruženje

| Varijabla | Opis |
|---|---|
| `REDIACC_WORKING_DIR` | Putanja montiranja repozitorija |
| `REDIACC_REPOSITORY` | GUID repozitorija |
| `REDIACC_NETWORK_ID` | Identifikator sandboxa repozitorija |
| `DOCKER_HOST` | Vlastiti Docker daemon repozitorija |
| `{SERVICE}_IP` | Adresa svake usluge, primjerice `POSTGRES_IP` |

Provjera ispravnosti, popravak, istek vremena i ponašanje pri gašenju opisani su na stranici [Životni ciklus datoteke Rediaccfile](/hr/docs/services-lifecycle).

## Pokretanje i zaustavljanje

```bash
rdc repo up my-app
rdc repo down my-app
```

`repo up` po potrebi montira repozitorij, pokreće njegov Docker daemon, iz Compose datoteka stvara mapu usluga i izvodi `up()` u svakoj datoteci Rediaccfile. Ispis zatim navodi rute proxyja za svaku uslugu, a prilagođene domene prikazuju se kao glavni URL.

| Zastavica | Vrijedi za | Opis |
|---|---|---|
| `--no-start` | `up` | Montira i priprema bez izvođenja `up()` |
| `--no-wait` | `up` | Vraća se čim se spremnici pokrenu. Provjere ispravnosti dovršavaju se u pozadini |
| `--unmount` | `down` | Zaustavlja i Docker daemon te daemontira repozitorij |
| `--skip-router-restart` | oboje | Ne osvježava rute proxyja |

Nakon `up()` svaka se HTTP usluga provjerava dok ne počne prihvaćati veze, pa prvi zahtjev ne nailazi na pogrešku 502 od proxyja. Provjera odustaje nakon 15 sekundi, a `--no-wait` je preskače.

## Skupne operacije

```bash
rdc repo up --all -m server-1
rdc repo down --all -m server-1
```

`down --all` zaustavlja i forkove. `up --all` pokreće forkove samo uz `--include-forks` i imenuje svaki koji izostavi, s naredbom koja ga pokreće.

| Zastavica | Opis |
|---|---|
| `--include-forks` | Samo za `up`: pokreće i forkove |
| `--dry-run` | Prikazuje što bi se dogodilo |
| `--parallel` | Samo za `up`: izvodi operacije paralelno |
| `--concurrency <n>` | Samo za `up`: najveći broj istodobnih operacija (zadano 3) |

## Tajne u Compose datotekama

Stvarne vjerodajnice držite izvan Compose datoteka i datoteka `.env` u repozitoriju jer ih forkovi nasljeđuju. [Tajne repozitorija](/hr/docs/repositories-secrets) ubacuju se pri postavljanju i ne kopiraju se u forkove.

## Povezano

- [Životni ciklus datoteke Rediaccfile](/hr/docs/services-lifecycle): provjera ispravnosti, popravak, istek vremena
- [Ovlasti i capabilities](/hr/docs/services-privileges)
- [Umrežavanje usluga](/hr/docs/services-networking)
- [Automatsko pokretanje pri podizanju sustava](/hr/docs/services-autostart)
- [Umrežavanje](/hr/docs/networking) i [CLI i agent na poslužitelju](/hr/docs/cli-and-server-agent)
