---
title: "Serveri viide: käsud"
description: "Renet'i käsud hoidlate, compose'i, deemonite, proksi, oleku, kontrollpunktide ja hoolduse jaoks serveris."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3.1
language: et
sourceHash: "c5377af213da0ba6"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Serveri viide: käsud

`renet` on serveripoolne binaarfail ja vajab juurõigusi (`sudo`). Enamikul ülesannetel on `rdc` vaste, mis käsitleb mandaate ja masina lahendamist ning mida eelistatakse töökohast. Käivita `renet <command> --help`, et näha kõiki lippe. Paigutuse ja töövoogude kohta vaata [Serveri viide](/et/docs/server-reference).

## Hoidlad

| Ülesanne | Käsk |
|---|---|
| Loetle | `renet repository list` |
| Üksikasjad | `renet repository status --name {uuid}` |
| Loo | `renet repository create --name {uuid} --network-id {id} --size 2G` |
| Käivita (haagi, seejärel `up()`) | `renet repository up --name {uuid} --network-id {id} --password-stdin` |
| Peata (`down()`) | `renet repository down --name {uuid} --network-id {id}` |
| Hargnemine (kohene, kirjutamisel kopeeriv) | `renet repository fork --name {uuid} --tag {tag}` |
| Kasvata töötades | `renet repository expand --name {uuid} --size 4G` |
| Kustuta koos kõigi andmetega | `renet repository delete --name {uuid} --network-id {id}` |

## Compose ja Docker

```bash
sudo renet compose -- up -d
sudo renet compose -- logs -f
sudo renet docker --network-id {id} -- ps
sudo renet docker --network-id {id} -- logs -f {container}
```

Käivita compose kataloogist, mis sisaldab faili `docker-compose.yml`.

## Olek

```bash
renet ps                      # overall status
renet list all                # system, containers and repositories
renet list containers         # containers across all daemons
renet list repositories       # status and disk usage
renet ips --network-id {id}   # IP allocations of one network
```

## Deemonid

Igal hoidlal on oma Dockeri deemon:

```bash
renet daemon status --network-id {id}
renet daemon start  --network-id {id}
renet daemon stop   --network-id {id}
renet daemon logs   --network-id {id}
```

## Proksi

```bash
renet proxy status      # proxy and router health
renet proxy routes      # configured routes
renet proxy refresh     # re-read routes from running containers
renet proxy up          # start (and `down` to stop)
renet proxy logs
```

Marsruudid tulevad konteineri siltidest. Vaata [Võrgundus](/et/docs/networking).

## Kontrollpunktid

Kontrollpunktid salvestavad töötavate konteinerite oleku (CRIU):

```bash
renet checkpoint create   --network-id {id}
renet checkpoint restore  --network-id {id}
renet checkpoint validate --network-id {id}
```

## Varukoopiad

Kasuta käskude `renet backup` asemel käske `rdc backup snapshot` ja `rdc repo push` või `rdc repo pull`, sest need haldavad mandaate ja masina lahendamist. Vaata [Varundamine ja taastamine](/et/docs/backup-restore).

## Hooldus

```bash
renet prune --dry-run       # preview orphaned networks and IPs
renet prune                 # remove them
renet datastore status      # datastore health
renet datastore validate    # filesystem integrity check
renet datastore expand      # grow the datastore online
```

## Failisüsteemi liivakast

SSH-seansid hoidlasse töötavad Landlocki failisüsteemi liivakastis. `renet sandbox-exec --detect` teatab, kas tuum seda toetab.

## Hub

`renet hub` paigaldab ja haldab kasutajapõhiseid keskkondi. Vaata [Hub](/et/docs/hub).

## Seotud

- [Serveri viide](/et/docs/server-reference)
- [Serveri viide: salvestus](/et/docs/server-reference-storage)
- [rdc vs renet](/et/docs/rdc-vs-renet)
