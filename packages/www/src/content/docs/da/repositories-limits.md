---
title: "Ressourcegrænser for repositories"
description: "Sæt loft over et repositorys hukommelse, CPU, disk-I/O og antal processer, og giv det et RAM-volumen."
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: da
sourceHash: "80b5e823cf4a4121"
---

# Ressourcegrænser for repositories

Et repository har som standard ingen grænse for hukommelse, CPU eller I/O, så ét travlt repository kan tage ressourcer fra værten og fra alle andre repositories på den. En grænse lægger loft over repositoryet som helhed: dets containere, `up()` og `down()` i dets Rediaccfile og dets RAM-volumen.

## Sæt grænser

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| Flag | Betydning |
|---|---|
| `--memory-max` | Loft for hukommelse (`10G`). Når loftet nås, afsluttes en af repositoryets containere på grund af hukommelsesmangel (OOM), og intet uden for repositoryet rammes |
| `--memory-high` | Drosselgrænse under loftet. Over den frigøres hukommelse mere aggressivt |
| `--cpu-max` | Loft for CPU i kerner (`4`, `2.5`) eller i procent (`250%`) |
| `--io-max` | Loft for disken: et vilkårligt udvalg af `rbps=`, `wbps=` (bytes pr. sekund), `riops=`, `wiops=` (operationer pr. sekund) |
| `--pids-max` | Loft for antal processer |
| `--ram-volume` | RAM-volumenets størrelse (se nedenfor) |
| `--clear-limits` | Fjern alle grænser og RAM-volumenet |
| `--force` | Tillad et hukommelsesloft under repositoryets aktuelle forbrug |

- Værdien `max` fjerner en enkelt grænse, for eksempel `--memory-max max` eller `--io-max wbps=max`.
- En ændring gælder for det kørende repository uden genstart.
- Når loftet nås, afsluttes kun den container, der har den største proces. De andre containere og alle andre repositories kører videre.
- `rdc machine status` viser hukommelsesforbruget i forhold til loftet, OOM-afslutninger og RAM-volumenet og nævner hvert repository uden et hukommelsesloft.

## Hvem der kan ændre grænser

Repositoryets containere, Rediaccfile og terminalsessioner kan hverken læse eller ændre dets grænser. En AI-agent, der ændrer grænserne for et grand-repository, skal have `REDIACC_ALLOW_GRAND_REPO`, ligesom ved en tilladelse til en sti. En fork kræver intet.

En fork arver det overordnede repositorys grænser og RAM-volumen, så en fork af et repository med loft kører aldrig uden loft.

## RAM-volumen

`--ram-volume 8G` giver repositoryet en RAM-disk i `.ram` i dets monteringsmappe. Containere binder en sti inde i den ligesom enhver sti i repositoryet, for eksempel `./.ram/data:/var/lib/data`.

Dets hukommelsessider tæller med i hukommelsesloftet, så loftet skal være mindst 1 GB over volumenets størrelse. `--memory-max 10G --ram-volume 8G` accepteres, og `--memory-max 8G --ram-volume 8G` afvises.

| Hændelse | Hvad der går tabt |
|---|---|
| `repo down --unmount`, planlagt genstart | Alt det, `down()` ikke gemmer |
| Nedbrud, strømsvigt, uplanlagt genstart | Alt siden den seneste `down()` |
| Sikkerhedskopi eller fork | Volumenet er ikke en del af imaget. En forks `up()` gendanner fra det overordnede repositorys seneste gemte data |

Mens volumenet er monteret, får `up()` og `down()` `REDIACC_RAM_DIR`. Mønsteret er dette: i `up()` gendanner du gemte data til `$REDIACC_RAM_DIR`, kun når `$REDIACC_RAM_DIR/.restored` mangler, og opretter derefter den markør. I `down()` stopper du tjenesterne og kopierer derefter dataene ud til en gemmemappe i repositoryet.

## Udgående trafik fra forks

`--egress <policy>` bestemmer, hvad en fork må nå på netværket: `none`, `registry`, `open` eller en kommasepareret liste over værter. `--egress-shells bound|exempt` vælger, om terminal- og VS Code-shells skal følge den politik.

## Relateret

- [Repositories](/da/docs/repositories)
- [Lagerplads og størrelse](/da/docs/repositories-storage)
- [Tjenester](/da/docs/services)
