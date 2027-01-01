---
title: "Hubi konfiguratsioon"
description: "Seadista Hubi keskkonnad siltidega: marsruudid, konteineri mallid, kasutajapõhine Docker, piirangud, konksud, jõudeoleku ajalõpp ja ajutine režiim."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: et
sourceHash: "612072087601eda5"
sourceCommit: "cb59141ddcf8bcec46738b87c27e23d7fe82c037"
---

# Hubi konfiguratsioon

Kogu Hubi käitumine seatakse siltidega Hubi teenusel. Saladused kuuluvad faili `hub/.env`, mitte kunagi silti. Paigaldamise kohta vaata [Hub](/et/docs/hub).

## Marsruudid

`rediacc.hub.route.<prefix>=<port>` vastendab `<prefix>.<domain>` kasutaja konteineri pordiga.

```yaml
labels:
  - "rediacc.hub.route.code=8080"      # code.example.com -> :8080
  - "rediacc.hub.route.term=7681"      # term.example.com -> :7681
```

Iga eesliide vajab ka Traefiki ruuterit, mis osutab Hubi pordile.

## Konteineri mall

| Silt | Tähendus | Vaikimisi |
|---|---|---|
| `rediacc.hub.image` | Konteineri tõmmis | lipp `--container-image` |
| `rediacc.hub.command` | Käivituskäsk, ühilduv `bash -c`-ga | puudub |
| `rediacc.hub.user` | Konteineri kasutaja, soovitatav mitte-juur | `vscode` |
| `rediacc.hub.workspace` | Tööruumi haakepunkt | `/workspace` |
| `rediacc.hub.shm_size` | Jagatud mälu baitides | 1 GB |
| `rediacc.hub.docker` | `per-user` annab igale kasutajale oma Dockeri deemoni | puudub |

Käsk võib kasutada `__SERVICE_IP__` (või `${SERVICE_IP}`) konteineri enda aadressi jaoks. Vorm `__` väldib compose'i enneaegset laiendamist.

## Kasutajapõhine Docker

Sildiga `rediacc.hub.docker=per-user` saab iga kasutaja oma `dockerd`-i, mis on nende konteineris saadaval kui `/var/run/docker.sock`. Kasutajad käivitavad `docker build` ja `docker run` ilma privilegeeritud konteinerite või Docker-in-Dockerita ega näe teiste kasutajate konteinereid ega tõmmiseid. Andmejuur säilib seansside vahel, seega on vahemällu salvestatud tõmmised pärast jõudeoleku ajalõppu endiselt olemas.

## Piirangud

| Silt | Näide | Kehtib |
|---|---|---|
| `rediacc.hub.limits.cpu` | `200%` (2 tuuma) | Konteinerile ja kasutaja deemonile |
| `rediacc.hub.limits.memory` | `8G` | Konteinerile ja kasutaja deemonile |

## Mitu malli

Kasutajad valivad malli sisselogimisel aadressiga `https://code.example.com/_hub/login?template=python`. Malli muutmine hilisemal sisselogimisel ehitab konteineri uuesti. Mallid määratakse siltidega `rediacc.hub.templates.<name>.<field>`, kus väljad on `image`, `command` ja `user`. `rediacc.hub.template` nimetab vaikimisi malli.

```yaml
labels:
  - "rediacc.hub.template=lite"
  - "rediacc.hub.templates.lite.image=ghcr.io/org/devcontainer:lite"
  - "rediacc.hub.templates.lite.command=exec openvscode-server --host __SERVICE_IP__ --port 8080"
  - "rediacc.hub.templates.python.image=python:3.12-slim"
  - "rediacc.hub.templates.python.command=pip install jupyterlab && exec jupyter lab --ip=__SERVICE_IP__ --port=8888"
```

Lamedad sildid `rediacc.hub.image` ja `rediacc.hub.command` määravad kaudse vaikemalli.

## Elutsükli konksud

Konksud töötavad konteineris konteineri kasutajana.

| Silt | Töötab |
|---|---|
| `rediacc.hub.hook.on_create` | Pärast konteineri loomist, ka pärast jõudeoleku ajalõppu |
| `rediacc.hub.hook.checkpoint.pre_dump` | Selles versioonis ei kutsuta |
| `rediacc.hub.hook.checkpoint.post_restore` | Selles versioonis ei kutsuta |

## Jõudeoleku ajalõpp

Kui konteiner on jõude olnud kauem kui `--idle-timeout`, eemaldab Hub selle ja peatab kasutaja deemoni. Tööruum ja kodukaust jäävad alles, välja arvatud ajutises režiimis. Järgmine külastus loob uue konteineri. Tööruumis ja kodukaustas olevad failid on olemas. Töötanud programme, terminaliseansse ega midagi mujale konteinerisse paigaldatut aga pole. `--idle-timeout=0` hoiab konteinereid piiramatult töös.

`--checkpoint` ja silt `rediacc.hub.checkpoint` ei avalda selles versioonis mõju.

## Ajutine režiim

`rediacc.hub.mode=ephemeral` annab iga uue konteineriga puhta keskkonna, demode, koolituse või CI jaoks. Tööruum on RAM-põhine, püsivat kodukausta pole ja kõik failid kaovad koos konteineriga. Vaikimisi `persistent` säilitab tööruumi ja kodukausta.

## Seotud

- [Hub](/et/docs/hub)
- [Hubi OAuth](/et/docs/hub-oauth)
- [Hubi tegevus](/et/docs/hub-operations)
