---
title: "GPU's"
description: "Geef een repository toegang tot een GPU met een CDI-apparaatmachtiging: toon de GPU's van de machine, verleen machtigingen voor apparaten of trek ze in, reserveer een kaart exclusief en werk op WSL."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 7
language: nl
sourceHash: "caa11265c095095e"
---

# GPU's

Een repository bereikt een GPU alleen via een **apparaatmachtiging**. De machine publiceert haar GPU's als benoemde apparaten, en een beheerder geeft een repository toestemming voor de namen die ze mag gebruiken. Een repository zonder machtiging krijgt geen GPU, en een [fork](/nl/docs/repositories) begint zonder machtiging, ook als de bovenliggende repository er een heeft.

Apparaatnamen volgen de Container Device Interface (CDI) die Docker 25 en later gebruikt, in de vorm `<vendor>/<class>=<device>`, bijvoorbeeld `nvidia.com/gpu=all`.

## Hoe een machtiging werkt

Elke repository draait een eigen Docker-daemon, die elke manier weigert om hardware aan een container te koppelen, dus opties bij `docker run` bereiken geen GPU. Een machtiging is de enige weg.

- Een machtiging noemt precies één apparaat: `nvidia.com/gpu=all` laat die naam toe en niet `nvidia.com/gpu=0`.
- Ze geldt vanaf het volgende Docker-verzoek, zonder herstart van de daemon.
- Een verkeerd gespelde naam wordt geweigerd bij het vastleggen van de machtiging.
- Forks en kopieën hebben een eigen machtiging nodig.

## De machine instellen

`rdc machine setup <machine>` detecteert de GPU's van de machine. Is er een NVIDIA-GPU, dan installeert de setup ook de NVIDIA Container Toolkit en publiceert de apparaten ervan. Bij elke setup worden ze ververst, zodat ze wijzigingen in de driver volgen.

Apparaatnamen:

- NVIDIA: `nvidia.com/gpu=all` en één naam per kaart.
- Elke render-node, zonder software van de fabrikant op de host: `rediacc.io/dri=renderD128`.
- AMD: `rediacc.io/amd=gpu0` per kaart, of `all`. Voor AMD-rekenwerk zijn de ROCm-bibliotheken in de containerimage nodig.

## Tonen, verlenen en intrekken

```bash
rdc machine gpu list server-1
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=all
rdc repo gpu revoke my-app@server-1 --device nvidia.com/gpu=all
```

`gpu list` toont elke GPU met naam, driverversie, geheugen en platform (native of WSL), elke apparaatnaam waarvoor een machtiging kan worden verleend en per naam de repository's die een machtiging hebben. Voeg `-o json` toe voor de volledige inventaris. Zowel `grant` als `revoke` kunt u herhalen met verschillende waarden voor `--device`.

Na een machtiging werkt `docker run --rm --device nvidia.com/gpu=all ubuntu:24.04 nvidia-smi -L` in die repository. Zonder machtiging wordt de opdracht geweigerd en noemt de melding de ontbrekende machtiging. Een ingetrokken apparaat blijft bij containers die het al hebben totdat ze herstarten.

## Exclusieve machtigingen

```bash
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=0 --exclusive
```

Een exclusieve machtiging reserveert een apparaat voor één repository: ze wordt geweigerd als een andere repository de naam al heeft, en latere machtigingen voor die naam worden geweigerd zolang ze bestaat. Het is een reservering, geen planner, dus containers binnen de gemachtigde repository delen de kaart nog steeds.

## Hulpprogramma's van de host in een Rediaccfile

Een hulpprogramma van de host zoals `nvidia-smi`, aangeroepen vanuit `up()` of `down()`, gebruikt dezelfde machtiging. Zonder machtiging mislukt het omdat het apparaat ontbreekt, en het journaal noemt de opdracht om de machtiging te verlenen. Een hulpprogramma dat meer nodig heeft dan het apparaat, heeft een padmachtiging nodig, zie [Rechten en capabilities](/nl/docs/services-privileges).

## Schrijfwijzen die geweigerd blijven

`docker run --gpus all`, `runtime: nvidia`, `gpus: all`, `deploy.resources.reservations.devices`, ruwe apparaten `/dev/dri` of `/dev/kfd`, bind-mounts onder `/dev` en cgroup-regels voor apparaten worden allemaal geweigerd, met of zonder machtiging. Gebruik in plaats daarvan de CDI-naam (`--device nvidia.com/gpu=all`, of `devices:` in compose, of `rediacc.io/dri=renderD128`). `group_add` met `video` of `render` wordt geaccepteerd maar verleent niets.

```yaml
services:
  inference:
    image: ubuntu:24.04
    command: nvidia-smi -L
    devices:
      - nvidia.com/gpu=all
```

## WSL

Op WSL2 levert de Windows-driver de GPU. De machine meldt haar platform als `wsl`, en de setup publiceert de NVIDIA-apparaten in WSL-vorm. Een driverupdate op Windows wordt opgepikt wanneer `rdc machine setup` de volgende keer draait. Verlenen, tonen en intrekken werken zoals op een native machine.

## Gerelateerd

- [Rechten en capabilities](/nl/docs/services-privileges)
- [Diensten](/nl/docs/services)
- [Repository's](/nl/docs/repositories)
