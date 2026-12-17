---
title: "Hubi konfiguratsioon"
description: "Seadista Hubi keskkonnad siltidega: marsruudid, konteineri mallid, kasutajapõhine Docker, piirangud, konksud, kontrollpunktid ja ajutine režiim."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: et
sourceHash: "9f048aa92252b14f"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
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

Sildiga `rediacc.hub.docker=per-user` saab iga kasutaja oma `dockerd`-i, mis on nende konteineris saadaval kui `/var/run/docker.sock`. Kasutajad käivitavad `docker build` ja `docker run` ilma privilegeeritud konteinerite või Docker-in-Dockerita ega näe teiste kasutajate konteinereid ega tõmmiseid. Andmejuur säilib seansside vahel, seega vahemällu salvestatud tõmmised elavad jõudeoleku kontrollpunktid üle.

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
| `rediacc.hub.hook.on_create` | Pärast konteineri esmast loomist |
| `rediacc.hub.hook.checkpoint.pre_dump` | Enne kontrollpunkti, et peatada protsessid, mille kontrollpunkti ei saa teha (X server, dbus) |
| `rediacc.hub.hook.checkpoint.post_restore` | Pärast taastamist, et need uuesti käivitada |

## Kontrollpunkt ja jõudeoleku ajalõpp

Käivita Hub lipuga `--checkpoint` ja nullist erineva `--idle-timeout`. Jõudeolevatest konteineritest tehakse siis kontrollpunkt ja kasutaja deemon peatub. Järgmine sisselogimine taastab avatud failid, protsessid ja terminaliseansid sekunditega. Pärast kolme järjestikust kontrollpunkti tõrget kasutaja puhul taandub Hub selle kasutaja konteineri peatamisele ja uuesti loomisele. `--idle-timeout=0` hoiab konteinereid piiramatult töös.

## Ajutine režiim

`rediacc.hub.mode=ephemeral` annab puhta keskkonna igal sisselogimisel, demode, koolituse või CI jaoks. Tööruum on RAM-põhine ja konteiner eemaldatakse peatamisel. Vaikimisi `persistent` säilitab tööruumi.

## Seotud

- [Hub](/et/docs/hub)
- [Hubi OAuth](/et/docs/hub-oauth)
- [Hubi tegevus](/et/docs/hub-operations)
