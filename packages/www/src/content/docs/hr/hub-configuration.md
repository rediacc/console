---
title: "Konfiguracija usluge Hub"
description: "Konfigurirajte Hub okruženja oznakama: rute, predloške spremnika, Docker po korisniku, ograničenja, kuke, istek neaktivnosti i efemerni način rada."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: hr
sourceHash: "612072087601eda5"
sourceCommit: "9cebff837d5360aba50bc00c0bc44c2db97a84df"
---

# Konfiguracija usluge Hub

Cjelokupno ponašanje usluge Hub postavlja se oznakama na usluzi Hub. Tajne pripadaju u `hub/.env`, nikada u oznake. Instalacija je opisana na stranici [Hub](/hr/docs/hub).

## Rute

`rediacc.hub.route.<prefix>=<port>` preslikava `<prefix>.<domain>` na port u korisnikovu spremniku.

```yaml
labels:
  - "rediacc.hub.route.code=8080"      # code.example.com -> :8080
  - "rediacc.hub.route.term=7681"      # term.example.com -> :7681
```

Svakom prefiksu potreban je i Traefik usmjerivač koji upućuje na port usluge Hub.

## Predložak spremnika

| Oznaka | Značenje | Zadano |
|---|---|---|
| `rediacc.hub.image` | Slika spremnika | zastavica `--container-image` |
| `rediacc.hub.command` | Naredba za pokretanje, kompatibilna s `bash -c` | nema |
| `rediacc.hub.user` | Korisnik u spremniku, preporučuje se korisnik koji nije root | `vscode` |
| `rediacc.hub.workspace` | Točka montiranja radnog prostora | `/workspace` |
| `rediacc.hub.shm_size` | Dijeljena memorija u bajtovima | 1 GB |
| `rediacc.hub.docker` | `per-user` daje svakom korisniku zaseban Docker daemon | nema |

Naredba može koristiti `__SERVICE_IP__` (ili `${SERVICE_IP}`) za vlastitu adresu spremnika. Oblik s `__` sprječava da ga compose prerano zamijeni vrijednošću.

## Docker po korisniku

Uz `rediacc.hub.docker=per-user` svaki korisnik dobiva zaseban `dockerd`, dostupan kao `/var/run/docker.sock` u njegovu spremniku. Korisnici pokreću `docker build` i `docker run` bez povlaštenih spremnika i bez postupka Docker-in-Docker, a ne vide spremnike ni slike drugih korisnika. Data-root ostaje sačuvan između sesija, pa su predmemorirane slike i dalje ondje nakon isteka vremena neaktivnosti.

## Ograničenja

| Oznaka | Primjer | Vrijedi za |
|---|---|---|
| `rediacc.hub.limits.cpu` | `200%` (2 jezgre) | Spremnik i korisnikov daemon |
| `rediacc.hub.limits.memory` | `8G` | Spremnik i korisnikov daemon |

## Više predložaka

Korisnici biraju predložak pri prijavi pomoću `https://code.example.com/_hub/login?template=python`. Promjena predloška pri kasnijoj prijavi ponovno izgrađuje spremnik. Predlošci se definiraju pomoću `rediacc.hub.templates.<name>.<field>`, pri čemu su polja `image`, `command` i `user`. `rediacc.hub.template` imenuje zadani predložak.

```yaml
labels:
  - "rediacc.hub.template=lite"
  - "rediacc.hub.templates.lite.image=ghcr.io/org/devcontainer:lite"
  - "rediacc.hub.templates.lite.command=exec openvscode-server --host __SERVICE_IP__ --port 8080"
  - "rediacc.hub.templates.python.image=python:3.12-slim"
  - "rediacc.hub.templates.python.command=pip install jupyterlab && exec jupyter lab --ip=__SERVICE_IP__ --port=8888"
```

Jednostavne oznake `rediacc.hub.image` i `rediacc.hub.command` određuju implicitni zadani predložak.

## Kuke životnog ciklusa

Kuke se izvode u spremniku kao korisnik spremnika.

| Oznaka | Izvodi se |
|---|---|
| `rediacc.hub.hook.on_create` | Nakon stvaranja spremnika, također nakon isteka vremena neaktivnosti |
| `rediacc.hub.hook.checkpoint.pre_dump` | U ovoj se verziji ne poziva |
| `rediacc.hub.hook.checkpoint.post_restore` | U ovoj se verziji ne poziva |

## Istek neaktivnosti

Kada je spremnik neaktivan dulje od `--idle-timeout`, Hub ga uklanja i zaustavlja korisnikov daemon. Radni prostor i početna mapa ostaju, osim u efemernom načinu rada. Sljedeći posjet stvara novi spremnik. Datoteke u radnom prostoru i u početnoj mapi su ondje. Pokrenuti programi, terminalske sesije i sve što je instalirano drugdje u spremniku više nisu ondje. `--idle-timeout=0` ostavlja spremnike pokrenutima neograničeno.

`--checkpoint` i oznaka `rediacc.hub.checkpoint` nemaju učinka u ovoj verziji.

## Efemerni način rada

`rediacc.hub.mode=ephemeral` daje čisto okruženje sa svakim novim spremnikom, za demonstracije, obuke ili CI. Radni prostor nalazi se u RAM-u, trajne početne mape nema, a sve datoteke nestaju zajedno sa spremnikom. Zadani način, `persistent`, čuva radni prostor i početnu mapu.

## Povezano

- [Hub](/hr/docs/hub)
- [Hub OAuth](/hr/docs/hub-oauth)
- [Rad s uslugom Hub](/hr/docs/hub-operations)
