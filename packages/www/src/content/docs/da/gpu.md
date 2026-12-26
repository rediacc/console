---
title: "GPU'er"
description: "Giv et repository adgang til en GPU med en CDI-enhedstilladelse: vis maskinens GPU'er, tildel og tilbagekald enheder, reserver et kort eksklusivt, og kør på WSL."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 7
language: da
sourceHash: "caa11265c095095e"
---

# GPU'er

Et repository får kun adgang til en GPU gennem en **enhedstilladelse**. Maskinen udstiller sine GPU'er som navngivne enheder, og en operatør giver et repository lov til at bruge bestemte navne. Et repository uden tilladelse får ingen GPU, og en [fork](/da/docs/repositories) starter uden tilladelse, også når det overordnede repository har en.

Enhedsnavnene følger Container Device Interface (CDI), som Docker 25 og nyere bruger, i formen `<vendor>/<class>=<device>`, for eksempel `nvidia.com/gpu=all`.

## Sådan virker en tilladelse

Hvert repository kører sin egen Docker-daemon, som afviser enhver måde at koble hardware til en container på, så flag til `docker run` kan ikke give adgang til en GPU. En tilladelse er den eneste vej.

- En tilladelse angiver præcis én enhed: `nvidia.com/gpu=all` tillader det navn og ikke `nvidia.com/gpu=0`.
- Den træder i kraft ved næste Docker-anmodning uden genstart af daemonen.
- Et forkert stavet navn afvises, når tilladelsen skrives.
- Forks og kopier skal have deres egen tilladelse.

## Klargør maskinen

`rdc machine setup <machine>` finder maskinens GPU'er. Når der er en NVIDIA-GPU, installerer opsætningen også NVIDIA Container Toolkit og udstiller dens enheder, og de opdateres ved hver opsætning, så de følger driverændringer.

Enhedsnavne:

- NVIDIA: `nvidia.com/gpu=all` og ét navn pr. kort.
- En hvilken som helst render-node, uden leverandørsoftware på værten: `rediacc.io/dri=renderD128`.
- AMD: `rediacc.io/amd=gpu0` pr. kort eller `all`. AMD-beregning kræver ROCm-bibliotekerne inde i containerens image.

## Vis, tildel og tilbagekald

```bash
rdc machine gpu list server-1
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=all
rdc repo gpu revoke my-app@server-1 --device nvidia.com/gpu=all
```

`gpu list` viser hver GPU med navn, driverversion, hukommelse og platform (native eller WSL), alle enhedsnavne, der kan tildeles, og de repositories, der har hver af dem. Tilføj `-o json` for hele oversigten. Både `grant` og `revoke` kan gentages med forskellige `--device`-værdier.

Efter en tildeling virker `docker run --rm --device nvidia.com/gpu=all ubuntu:24.04 nvidia-smi -L` i det repository. Uden tilladelsen afvises kommandoen, og meddelelsen nævner den manglende tilladelse. En tilbagekaldt enhed bliver hos de containere, der allerede har den, indtil de genstartes.

## Eksklusive tilladelser

```bash
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=0 --exclusive
```

En eksklusiv tilladelse reserverer en enhed til ét repository: den afvises, når et andet repository har navnet, og senere tildelinger af det navn afvises, så længe den gælder. Det er en reservation, ikke en planlægger, så containerne i det repository, der har tilladelsen, deler stadig kortet.

## Værktøjer på værten i en Rediaccfile

Et værktøj på værten som `nvidia-smi`, der kaldes fra `up()` eller `down()`, bruger den samme tilladelse. Uden den fejler værktøjet, fordi enheden mangler, og journalen nævner kommandoen til tildeling. Et værktøj, der har brug for mere end enheden, kræver en stitilladelse, se [Rettigheder](/da/docs/services-privileges).

## Skrivemåder, der fortsat afvises

`docker run --gpus all`, `runtime: nvidia`, `gpus: all`, `deploy.resources.reservations.devices`, rå `/dev/dri`- eller `/dev/kfd`-enheder, binds under `/dev` og cgroup-regler for enheder afvises alle, med eller uden tilladelse. Brug CDI-navnet i stedet (`--device nvidia.com/gpu=all`, eller `devices:` i compose, eller `rediacc.io/dri=renderD128`). `group_add` med `video` eller `render` accepteres, men giver ingen adgang.

```yaml
services:
  inference:
    image: ubuntu:24.04
    command: nvidia-smi -L
    devices:
      - nvidia.com/gpu=all
```

## WSL

På WSL2 leverer Windows-driveren GPU'en. Maskinen melder sin platform som `wsl`, og opsætningen udstiller NVIDIA-enhederne i WSL-form. En driveropdatering på Windows fanges, næste gang `rdc machine setup` kører. Tildeling, visning og tilbagekaldelse virker som på en native maskine.

## Relateret

- [Rettigheder og capabilities](/da/docs/services-privileges)
- [Tjenester](/da/docs/services)
- [Repositories](/da/docs/repositories)
