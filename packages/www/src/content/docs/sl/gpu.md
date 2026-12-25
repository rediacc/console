---
title: "Grafične kartice (GPU)"
description: "Dajte repozitoriju dostop do GPU z dovoljenjem za napravo CDI: izpišite GPU na stroju, dodelite in prekličite naprave, izključno rezervirajte kartico in delajte v WSL."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 7
language: sl
sourceHash: "caa11265c095095e"
---

# Grafične kartice (GPU)

Repozitorij doseže GPU samo z **dovoljenjem za napravo**. Stroj objavi svoje GPU kot poimenovane naprave, operater pa repozitoriju dodeli imena, ki jih sme uporabljati. Repozitorij brez dovoljenja ne dobi nobenega GPU, [fork](/sl/docs/repositories) pa začne brez dovoljenja, tudi če ga izvirnik ima.

Imena naprav sledijo vmesniku Container Device Interface (CDI), ki ga uporablja Docker 25 in novejši, v obliki `<vendor>/<class>=<device>`, na primer `nvidia.com/gpu=all`.

## Kako deluje dovoljenje

Vsak repozitorij poganja lasten demon Docker, ki zavrne vse načine priključitve strojne opreme na vsebnik, zato zastavice za `docker run` ne dosežejo GPU. Dovoljenje je edina pot.

- Dovoljenje navede natanko eno napravo: `nvidia.com/gpu=all` dovoli to ime, ne pa `nvidia.com/gpu=0`.
- Velja od naslednje zahteve Docker, brez ponovnega zagona demona.
- Napačno zapisano ime je zavrnjeno že ob zapisu dovoljenja.
- Forki in kopije potrebujejo svoje dovoljenje.

## Priprava stroja

`rdc machine setup <machine>` zazna GPU na stroju. Če je prisoten GPU NVIDIA, priprava namesti tudi NVIDIA Container Toolkit in objavi njegove naprave, ob vsaki pripravi pa jih osveži, da sledijo spremembam gonilnika.

Imena naprav:

- NVIDIA: `nvidia.com/gpu=all` in po eno ime za vsako kartico.
- Katero koli izrisovalno vozlišče, brez programske opreme proizvajalca na gostitelju: `rediacc.io/dri=renderD128`.
- AMD: `rediacc.io/amd=gpu0` za vsako kartico ali `all`. Za računanje na AMD morajo biti knjižnice ROCm v sliki vsebnika.

## Izpis, dodelitev in preklic

```bash
rdc machine gpu list server-1
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=all
rdc repo gpu revoke my-app@server-1 --device nvidia.com/gpu=all
```

`gpu list` prikaže vsak GPU z imenom, različico gonilnika, pomnilnikom in platformo (izvorna ali WSL), vsa imena naprav, ki jih je mogoče dodeliti, in repozitorije, ki imajo posamezno. Za celoten popis dodajte `-o json`. `grant` in `revoke` lahko ponovite z različnimi vrednostmi `--device`.

Po dodelitvi v tem repozitoriju deluje `docker run --rm --device nvidia.com/gpu=all ubuntu:24.04 nvidia-smi -L`. Brez dovoljenja je ukaz zavrnjen, sporočilo pa navede manjkajoče dovoljenje. Preklicana naprava ostane pri vsebnikih, ki jo že imajo, do njihovega ponovnega zagona.

## Izključna dovoljenja

```bash
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=0 --exclusive
```

Izključno dovoljenje rezervira napravo za en repozitorij: zavrnjeno je, če ime že ima drug repozitorij, dokler velja, pa so zavrnjene tudi poznejše dodelitve tega imena. To je rezervacija in ne razporejevalnik, zato si vsebniki znotraj repozitorija z dovoljenjem kartico še vedno delijo.

## Orodja gostitelja v Rediaccfile

Orodje gostitelja, kot je `nvidia-smi`, poklicano iz `up()` ali `down()`, uporablja isto dovoljenje. Brez njega orodje ne uspe, ker naprave ni, dnevnik pa navede ukaz za dodelitev. Orodje, ki potrebuje več kot napravo, potrebuje dovoljenje za pot, glejte [Pravice](/sl/docs/services-privileges).

## Zapisi, ki ostanejo zavrnjeni

`docker run --gpus all`, `runtime: nvidia`, `gpus: all`, `deploy.resources.reservations.devices`, neposredne naprave `/dev/dri` ali `/dev/kfd`, priklopi pod `/dev` in pravila cgroup za naprave so zavrnjeni, z dovoljenjem ali brez. Namesto tega uporabite ime CDI (`--device nvidia.com/gpu=all`, `devices:` v compose ali `rediacc.io/dri=renderD128`). `group_add` z `video` ali `render` je sprejet, a ne dodeli ničesar.

```yaml
services:
  inference:
    image: ubuntu:24.04
    command: nvidia-smi -L
    devices:
      - nvidia.com/gpu=all
```

## WSL

V WSL2 GPU zagotovi gonilnik za Windows. Stroj sporoči platformo `wsl`, priprava pa objavi naprave NVIDIA v obliki za WSL. Posodobitev gonilnika v sistemu Windows se upošteva ob naslednjem zagonu `rdc machine setup`. Dodelitev, izpis in preklic delujejo kot na izvornem stroju.

## Povezane strani

- [Pravice in zmožnosti](/sl/docs/services-privileges)
- [Storitve](/sl/docs/services)
- [Repozitoriji](/sl/docs/repositories)
