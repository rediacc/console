---
title: GPU:er
description: "Ge ett repository tillgång till en GPU med en enhetsbehörighet enligt CDI: lista maskinens GPU:er, ge och återkalla enheter, reservera ett kort exklusivt och kör på WSL."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 7
language: sv
sourceHash: "caa11265c095095e"
---

# GPU:er

Ett repository når en GPU bara genom en **enhetsbehörighet**. Maskinen publicerar sina GPU:er som namngivna enheter, och en operatör ger ett repository de namn som det får använda. Ett repository utan behörighet får ingen GPU, och en [fork](/sv/docs/repositories) börjar utan behörighet även om originalet har en.

Enhetsnamnen följer Container Device Interface (CDI), som används av Docker 25 och senare, i formen `<vendor>/<class>=<device>`, till exempel `nvidia.com/gpu=all`.

## Så fungerar en behörighet

Varje repository kör en egen Docker-daemon som nekar alla sätt att koppla hårdvara till en container, så flaggor till `docker run` kan inte nå en GPU. En behörighet är den enda vägen.

- En behörighet anger exakt en enhet: `nvidia.com/gpu=all` släpper in det namnet och inte `nvidia.com/gpu=0`.
- Den börjar gälla vid nästa förfrågan till Docker, utan omstart av daemonen.
- Ett felstavat namn nekas när behörigheten skrivs.
- Forkar och kopior behöver en egen behörighet.

## Förbered maskinen

`rdc machine setup <machine>` identifierar maskinens GPU:er. Om det finns en NVIDIA-GPU installerar förberedelsen även NVIDIA Container Toolkit och publicerar dess enheter, och den uppdaterar dem vid varje körning så att de följer ändringar av drivrutinen.

Enhetsnamn:

- NVIDIA: `nvidia.com/gpu=all` och ett namn per kort.
- Valfri render-nod, utan programvara från tillverkaren på värden: `rediacc.io/dri=renderD128`.
- AMD: `rediacc.io/amd=gpu0` per kort, eller `all`. Beräkningar på AMD kräver ROCm-biblioteken i containeravbildningen.

## Lista, ge och återkalla

```bash
rdc machine gpu list server-1
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=all
rdc repo gpu revoke my-app@server-1 --device nvidia.com/gpu=all
```

`gpu list` visar varje GPU med namn, drivrutinsversion, minne och plattform (direkt på maskinen eller WSL), alla enhetsnamn som går att ge behörighet till och vilka repositoryn som har vart och ett. Lägg till `-o json` för hela inventeringen. Både `grant` och `revoke` kan upprepas med olika värden för `--device`.

När behörigheten är given fungerar `docker run --rm --device nvidia.com/gpu=all ubuntu:24.04 nvidia-smi -L` i det repositoryt. Utan behörigheten nekas kommandot, och meddelandet anger vilken behörighet som saknas. En återkallad enhet finns kvar hos containrar som redan har den tills de startas om.

## Exklusiva behörigheter

```bash
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=0 --exclusive
```

En exklusiv behörighet reserverar en enhet för ett repository: den nekas om ett annat repository har namnet, och senare behörigheter för det namnet nekas så länge den gäller. Det är en reservation, inte en schemaläggare, så containrar i det repository som har behörigheten delar fortfarande på kortet.

## Värdverktyg i en Rediaccfile

Ett värdverktyg som `nvidia-smi` som anropas från `up()` eller `down()` använder samma behörighet. Utan den misslyckas verktyget eftersom enheten saknas, och journalen anger kommandot som ger behörigheten. Ett verktyg som behöver mer än enheten behöver en behörighet för sökvägen, se [Behörigheter](/sv/docs/services-privileges).

## Skrivsätt som fortsatt nekas

`docker run --gpus all`, `runtime: nvidia`, `gpus: all`, `deploy.resources.reservations.devices`, råa enheter under `/dev/dri` eller `/dev/kfd`, bindningar under `/dev` och regler för enheter i cgroup nekas alla, med eller utan behörighet. Använd CDI-namnet i stället (`--device nvidia.com/gpu=all`, eller `devices:` i compose, eller `rediacc.io/dri=renderD128`). `group_add` med `video` eller `render` accepteras men ger ingenting.

```yaml
services:
  inference:
    image: ubuntu:24.04
    command: nvidia-smi -L
    devices:
      - nvidia.com/gpu=all
```

## WSL

På WSL2 är det Windows-drivrutinen som tillhandahåller GPU:n. Maskinen rapporterar sin plattform som `wsl`, och förberedelsen publicerar NVIDIA-enheterna i WSL-form. En uppdatering av drivrutinen i Windows fångas upp nästa gång `rdc machine setup` körs. Att ge, lista och återkalla fungerar som på en vanlig maskin.

## Relaterat

- [Behörigheter och capabilities](/sv/docs/services-privileges)
- [Tjänster](/sv/docs/services)
- [Repositoryn](/sv/docs/repositories)
