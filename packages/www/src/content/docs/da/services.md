---
title: Tjenester
description: >-
  Udrul og administrer containeriserede tjenester med en Rediaccfile: start, stop,
  samlede handlinger og de compose-regler, hver tjeneste følger.
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5
language: da
sourceHash: "01421373905c026d"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Tjenester

Tjenester er de containere, et repository kører. En **Rediaccfile**, et Bash-script i repositoryet, definerer, hvordan de starter og stopper, og `renet compose`, kommandoen i Rediacc-agenten på maskinen, kører dem på repositoryets egen Docker-daemon.

## Rediaccfile

En Rediaccfile hedder `Rediaccfile` eller `rediaccfile` og ligger i roden af repositoryet eller i en undermappe på første niveau. Skjulte mapper springes over. Filen indlæses med source, så dens funktioner deler én shell og ser det eksporterede miljø.

| Funktion | Kører når | Ved fejl |
|---|---|---|
| `up()` | Repositoryet starter | En fejl i roden stopper det hele. En fejl i en undermappe logges, og resten fortsætter |
| `down()` | Repositoryet stopper | Efter bedste evne: alle Rediaccfiles forsøges |
| `health()` | Et sundhedstjek kører | Exit `0` ok, `1` advarsel, `2` fejl, `75` varmer stadig op |
| `repair()` | `rdc repo repair` | Retter det, dens egen `health()` har rapporteret |

Alle funktioner er valgfrie. En minimal fil:

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

Brug `renet compose --` i stedet for `docker compose`: den anvender værtsnetværk, tildeler IP-adresser og tilføjer de labels, proxyen har brug for, og almindelig `docker compose` afvises. Brug ikke `sudo docker`: `sudo` fjerner `DOCKER_HOST`, og Rediacc blokerer det.

### Rækkefølge og opbygning

`up` kører roden først og derefter undermapperne fra A til Z. `down` kører undermapperne fra Z til A og derefter roden. Uafhængige grupper af tjenester får hver sin undermappe med egen Rediaccfile og compose-fil.

### Miljø

| Variabel | Beskrivelse |
|---|---|
| `REDIACC_WORKING_DIR` | Repositoryets monteringssti |
| `REDIACC_REPOSITORY` | Repositoryets GUID |
| `REDIACC_NETWORK_ID` | Identifikation af repositoryets isolerede miljø |
| `DOCKER_HOST` | Repositoryets egen Docker-daemon |
| `{SERVICE}_IP` | Adressen for hver tjeneste, for eksempel `POSTGRES_IP` |

Sundhed, reparation, timeouts og adfærd ved nedlukning står under [Rediaccfiles livscyklus](/da/docs/services-lifecycle).

## Start og stop

```bash
rdc repo up my-app
rdc repo down my-app
```

`repo up` monterer repositoryet, hvis det er nødvendigt, starter dets Docker-daemon, genererer oversigten over tjenester ud fra compose-filerne og kører `up()` i hver Rediaccfile. Outputtet viser derefter proxyruterne for hver tjeneste, og egne domæner vises som den primære URL. 

| Flag | Gælder for | Beskrivelse |
|---|---|---|
| `--no-start` | `up` | Montér og forbered uden at køre `up()` |
| `--no-wait` | `up` | Returner, når containerne er startet. Sundhedstjek afsluttes i baggrunden |
| `--unmount` | `down` | Stop også Docker-daemonen, og afmontér repositoryet |
| `--skip-router-restart` | begge | Opdater ikke proxyruterne |

Efter `up()` prøves hver HTTP-tjeneste, indtil den modtager forbindelser, så den første anmodning ikke møder en 502 fra proxyen. Prøven giver op efter 15 sekunder, og `--no-wait` springer den over.

## Samlede handlinger

```bash
rdc repo up --all -m server-1
rdc repo down --all -m server-1
```

`down --all` stopper også forks. `up --all` starter kun forks med `--include-forks` og nævner hver enkelt, den udelader, med den kommando, der starter den.

| Flag | Beskrivelse |
|---|---|
| `--include-forks` | Kun `up`: start også forks |
| `--dry-run` | Vis, hvad der ville ske |
| `--parallel` | Kun `up`: kør handlingerne parallelt |
| `--concurrency <n>` | Kun `up`: maksimalt antal samtidige handlinger (standard 3) |

## Hemmeligheder i compose

Hold rigtige adgangsoplysninger ude af compose-filer og `.env`-filer i repositoryet, for forks arver dem. [Hemmeligheder i repositories](/da/docs/repositories-secrets) indsættes ved udrulningen og kopieres ikke til forks.

## Relateret

- [Rediaccfiles livscyklus](/da/docs/services-lifecycle): sundhed, reparation, timeouts
- [Rettigheder og capabilities](/da/docs/services-privileges)
- [Netværk for tjenester](/da/docs/services-networking)
- [Autostart ved opstart](/da/docs/services-autostart)
- [Netværk](/da/docs/networking) og [CLI'en og serveragenten](/da/docs/cli-and-server-agent)
