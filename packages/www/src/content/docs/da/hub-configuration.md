---
title: "Konfiguration af Hub"
description: "Konfigurer Hub-miljøer med labels: ruter, containerskabeloner, Docker pr. bruger, grænser, hooks, tidsgrænse ved inaktivitet og flygtig tilstand."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: da
sourceHash: "612072087601eda5"
sourceCommit: "cb59141ddcf8bcec46738b87c27e23d7fe82c037"
---

# Konfiguration af Hub

Al adfærd i Hub styres med labels på Hub-tjenesten. Hemmeligheder hører hjemme i `hub/.env`, aldrig i labels. Se [Hub](/da/docs/hub) om installationen.

## Ruter

`rediacc.hub.route.<prefix>=<port>` knytter `<prefix>.<domain>` til en port på brugerens container.

```yaml
labels:
  - "rediacc.hub.route.code=8080"      # code.example.com -> :8080
  - "rediacc.hub.route.term=7681"      # term.example.com -> :7681
```

Hvert præfiks kræver også en Traefik-router, der peger på Hubs port.

## Containerskabelon

| Label | Betydning | Standard |
|---|---|---|
| `rediacc.hub.image` | Containerimage | Flaget `--container-image` |
| `rediacc.hub.command` | Startkommando, kompatibel med `bash -c` | ingen |
| `rediacc.hub.user` | Containerbruger, helst ikke root | `vscode` |
| `rediacc.hub.workspace` | Monteringspunkt for arbejdsområdet | `/workspace` |
| `rediacc.hub.shm_size` | Delt hukommelse i byte | 1 GB |
| `rediacc.hub.docker` | `per-user` giver hver bruger sin egen Docker-daemon | ingen |

Kommandoen kan bruge `__SERVICE_IP__` (eller `${SERVICE_IP}`) til containerens egen adresse. Formen med `__` undgår, at compose udfylder den for tidligt.

## Docker pr. bruger

Med `rediacc.hub.docker=per-user` får hver bruger sin egen `dockerd`, der er tilgængelig som `/var/run/docker.sock` i brugerens container. Brugerne kører `docker build` og `docker run` uden privilegerede containere eller Docker-in-Docker og kan ikke se andre brugeres containere eller images. Data-root bevares mellem sessioner, så cachede images stadig er der efter en timeout ved inaktivitet.

## Grænser

| Label | Eksempel | Gælder for |
|---|---|---|
| `rediacc.hub.limits.cpu` | `200%` (2 kerner) | Containeren og brugerens daemon |
| `rediacc.hub.limits.memory` | `8G` | Containeren og brugerens daemon |

## Flere skabeloner

Brugerne vælger en skabelon ved login med `https://code.example.com/_hub/login?template=python`. Skifter brugeren skabelon ved et senere login, bygges containeren på ny. Skabeloner defineres med `rediacc.hub.templates.<name>.<field>`, hvor felterne er `image`, `command` og `user`. `rediacc.hub.template` angiver standardskabelonen.

```yaml
labels:
  - "rediacc.hub.template=lite"
  - "rediacc.hub.templates.lite.image=ghcr.io/org/devcontainer:lite"
  - "rediacc.hub.templates.lite.command=exec openvscode-server --host __SERVICE_IP__ --port 8080"
  - "rediacc.hub.templates.python.image=python:3.12-slim"
  - "rediacc.hub.templates.python.command=pip install jupyterlab && exec jupyter lab --ip=__SERVICE_IP__ --port=8888"
```

De flade labels `rediacc.hub.image` og `rediacc.hub.command` definerer den underforståede standardskabelon.

## Livscyklus-hooks

Hooks kører i containeren som containerbrugeren.

| Label | Kører |
|---|---|
| `rediacc.hub.hook.on_create` | Når en container er oprettet, også efter en timeout ved inaktivitet |
| `rediacc.hub.hook.checkpoint.pre_dump` | Kaldes ikke i denne version |
| `rediacc.hub.hook.checkpoint.post_restore` | Kaldes ikke i denne version |

## Tidsgrænse ved inaktivitet

Når en container har været inaktiv længere end `--idle-timeout`, fjerner Hub den og stopper brugerens daemon. Arbejdsområdet og hjemmemappen bevares, undtagen i flygtig tilstand. Næste besøg opretter en ny container. Filerne i arbejdsområdet og i hjemmemappen er der. Kørende programmer, terminalsessioner og alt, der er installeret andre steder i containeren, er der ikke. `--idle-timeout=0` lader containerne køre på ubestemt tid.

`--checkpoint` og labelen `rediacc.hub.checkpoint` har ingen virkning i denne version.

## Flygtig tilstand

`rediacc.hub.mode=ephemeral` giver et rent miljø med hver ny container, til demoer, undervisning eller CI. Arbejdsområdet ligger i RAM, der er ingen blivende hjemmemappe, og alle filer forsvinder med containeren. Standarden, `persistent`, bevarer arbejdsområdet og hjemmemappen.

## Relateret

- [Hub](/da/docs/hub)
- [OAuth i Hub](/da/docs/hub-oauth)
- [Drift af Hub](/da/docs/hub-operations)
