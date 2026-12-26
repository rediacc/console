---
title: "Konfiguracija usluge Hub"
description: "Konfigurirajte Hub okruženja oznakama: rute, predloške spremnika, Docker po korisniku, ograničenja, kuke, kontrolne točke i efemerni način rada."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: hr
sourceHash: "9f048aa92252b14f"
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

Uz `rediacc.hub.docker=per-user` svaki korisnik dobiva zaseban `dockerd`, dostupan kao `/var/run/docker.sock` u njegovu spremniku. Korisnici pokreću `docker build` i `docker run` bez povlaštenih spremnika i bez postupka Docker-in-Docker, a ne vide spremnike ni slike drugih korisnika. Data-root ostaje sačuvan između sesija, pa predmemorirane slike preživljavaju kontrolne točke zbog neaktivnosti.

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
| `rediacc.hub.hook.on_create` | Nakon prvog stvaranja spremnika |
| `rediacc.hub.hook.checkpoint.pre_dump` | Prije kontrolne točke, radi zaustavljanja procesa za koje se ne može napraviti kontrolna točka (X poslužitelj, dbus) |
| `rediacc.hub.hook.checkpoint.post_restore` | Nakon obnove, radi njihova ponovnog pokretanja |

## Kontrolna točka i istek neaktivnosti

Pokrenite Hub s `--checkpoint` i vrijednošću `--idle-timeout` različitom od nule. Tada se za neaktivne spremnike stvara kontrolna točka, a korisnikov se daemon zaustavlja. Sljedeća prijava u nekoliko sekundi obnavlja otvorene datoteke, procese i terminalske sesije. Nakon tri uzastopna neuspjeha kontrolne točke za nekog korisnika Hub umjesto toga zaustavlja i ponovno stvara spremnik tog korisnika. `--idle-timeout=0` ostavlja spremnike pokrenutima neograničeno.

## Efemerni način rada

`rediacc.hub.mode=ephemeral` daje čisto okruženje pri svakoj prijavi, za demonstracije, obuke ili CI. Radni prostor nalazi se u RAM-u, a spremnik se uklanja pri zaustavljanju. Zadani način, `persistent`, čuva radni prostor.

## Povezano

- [Hub](/hr/docs/hub)
- [Hub OAuth](/hr/docs/hub-oauth)
- [Rad s uslugom Hub](/hr/docs/hub-operations)
