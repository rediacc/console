---
title: "Grafické karty (GPU)"
description: "Dajte repozitáru prístup ku GPU cez povolenie zariadenia CDI: vypíšte GPU stroja, povoľte a odoberte zariadenia, vyhraďte kartu výlučne a používajte GPU vo WSL."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 7
language: sk
sourceHash: "caa11265c095095e"
---

# Grafické karty (GPU)

Repozitár sa dostane ku GPU len cez **povolenie zariadenia**. Stroj zverejňuje svoje GPU ako pomenované zariadenia a prevádzkovateľ povolí repozitáru názvy, ktoré smie používať. Repozitár bez povolenia nedostane žiadne GPU a [fork](/sk/docs/repositories) začína bez povolenia, aj keď ho rodič má.

Názvy zariadení sa riadia špecifikáciou Container Device Interface (CDI), ktorú používa Docker 25 a novší, v tvare `<vendor>/<class>=<device>`, napríklad `nvidia.com/gpu=all`.

## Ako funguje povolenie

Každý repozitár má vlastného démona Docker, ktorý odmieta každý spôsob pripojenia hardvéru ku kontajneru, takže prepínače príkazu `docker run` sa ku GPU nedostanú. Povolenie je jediná cesta.

- Povolenie uvádza presne jedno zariadenie: `nvidia.com/gpu=all` pustí tento názov, ale nie `nvidia.com/gpu=0`.
- Platí od ďalšej požiadavky na Docker, bez reštartu démona.
- Nesprávne napísaný názov sa odmietne už pri zápise povolenia.
- Forky a kópie potrebujú vlastné povolenie.

## Príprava stroja

`rdc machine setup <machine>` zistí GPU stroja. Ak je prítomné GPU NVIDIA, nastavenie nainštaluje aj NVIDIA Container Toolkit a zverejní jeho zariadenia. Pri každom nastavení ich obnoví, aby zodpovedali zmenám ovládačov.

Názvy zariadení:

- NVIDIA: `nvidia.com/gpu=all` a jeden názov pre každú kartu.
- Ľubovoľný renderovací uzol, bez softvéru výrobcu na hostiteľovi: `rediacc.io/dri=renderD128`.
- AMD: `rediacc.io/amd=gpu0` pre jednotlivú kartu alebo `all`. Výpočty na AMD potrebujú knižnice ROCm v obraze kontajnera.

## Výpis, povolenie a odobratie

```bash
rdc machine gpu list server-1
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=all
rdc repo gpu revoke my-app@server-1 --device nvidia.com/gpu=all
```

`gpu list` zobrazí každé GPU s názvom, verziou ovládača, pamäťou a platformou (natívna alebo WSL), všetky názvy zariadení, ktoré možno povoliť, a repozitáre, ktoré ich majú. Úplný inventár získate pridaním `-o json`. `grant` aj `revoke` možno opakovať s rôznymi hodnotami `--device`.

Po povolení funguje v tomto repozitári `docker run --rm --device nvidia.com/gpu=all ubuntu:24.04 nvidia-smi -L`. Bez povolenia sa odmietne a správa uvedie chýbajúce povolenie. Odobraté zariadenie zostáva kontajnerom, ktoré ho už majú, až do ich reštartu.

## Výlučné povolenia

```bash
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=0 --exclusive
```

Výlučné povolenie vyhradí zariadenie pre jeden repozitár: odmietne sa, ak názov už má iný repozitár, a kým platí, neskoršie povolenia tohto názvu sa odmietajú. Je to rezervácia, nie plánovač, takže kontajnery v rámci povoleného repozitára kartu stále zdieľajú.

## Nástroje hostiteľa v súbore Rediaccfile

Nástroj hostiteľa, napríklad `nvidia-smi` volaný z `up()` alebo `down()`, používa to isté povolenie. Bez neho nástroj zlyhá, pretože zariadenie chýba, a v žurnáli sa uvedie príkaz na povolenie. Nástroj, ktorý potrebuje viac ako zariadenie, potrebuje povolenie cesty, pozrite si [Oprávnenia a capabilities](/sk/docs/services-privileges).

## Zápisy, ktoré sa vždy odmietnu

`docker run --gpus all`, `runtime: nvidia`, `gpus: all`, `deploy.resources.reservations.devices`, priame zariadenia `/dev/dri` alebo `/dev/kfd`, pripojenia z `/dev` a pravidlá cgroup pre zariadenia sa odmietajú s povolením aj bez neho. Použite namiesto nich názov CDI (`--device nvidia.com/gpu=all`, `devices:` v compose alebo `rediacc.io/dri=renderD128`). `group_add` s `video` alebo `render` sa prijme, ale nič nepovoľuje.

```yaml
services:
  inference:
    image: ubuntu:24.04
    command: nvidia-smi -L
    devices:
      - nvidia.com/gpu=all
```

## WSL

Vo WSL2 poskytuje GPU ovládač systému Windows. Stroj hlási platformu `wsl` a nastavenie zverejní zariadenia NVIDIA v tvare pre WSL. Aktualizácia ovládača vo Windows sa prejaví pri ďalšom spustení `rdc machine setup`. Povolenie, výpis a odobratie fungujú ako na natívnom stroji.

## Súvisiace

- [Oprávnenia a capabilities](/sk/docs/services-privileges)
- [Služby](/sk/docs/services)
- [Repozitáre](/sk/docs/repositories)
