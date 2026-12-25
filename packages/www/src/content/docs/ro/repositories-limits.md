---
title: "Limite de resurse pentru depozite"
description: "Limitați memoria, CPU, operațiunile de disc și numărul de procese ale unui depozit și dați-i un volum RAM."
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: ro
sourceHash: "80b5e823cf4a4121"
---

# Limite de resurse pentru depozite

Implicit, un depozit nu are nicio limită de memorie, CPU sau I/O, așa că un depozit foarte solicitat poate lua resurse de la gazdă și de la toate celelalte depozite de pe ea. O limită plafonează depozitul în ansamblu: containerele lui, funcțiile `up()` și `down()` din Rediaccfile și volumul RAM.

## Setarea limitelor

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| Opțiune | Semnificație |
|---|---|
| `--memory-max` | Plafonul de memorie (`10G`). La plafon, unul dintre containerele depozitului este oprit prin OOM, iar nimic din afara depozitului nu este afectat |
| `--memory-high` | Pragul de încetinire, sub plafon, peste care memoria este recuperată mai agresiv |
| `--cpu-max` | Plafonul de CPU în nuclee (`4`, `2.5`) sau ca procent (`250%`) |
| `--io-max` | Plafonul de disc: orice combinație din `rbps=`, `wbps=` (octeți pe secundă), `riops=`, `wiops=` (operațiuni pe secundă) |
| `--pids-max` | Plafonul de procese |
| `--ram-volume` | Dimensiunea volumului RAM (vedeți mai jos) |
| `--clear-limits` | Elimină toate limitele și volumul RAM |
| `--force` | Permite un plafon de memorie sub consumul actual al depozitului |

- Valoarea `max` elimină o singură limită, de exemplu `--memory-max max` sau `--io-max wbps=max`.
- O modificare se aplică depozitului pornit fără repornire.
- Când se atinge plafonul, este oprit numai containerul care conține cel mai mare proces. Celelalte containere și toate celelalte depozite continuă să ruleze.
- `rdc machine status` arată consumul de memorie față de plafon, opririle OOM și volumul RAM și numește fiecare depozit fără plafon de memorie.

## Cine poate modifica limitele

Containerele, Rediaccfile-ul și sesiunile de terminal ale depozitului nu pot nici citi, nici modifica limitele lui. Un agent AI care modifică limitele unui depozit grand are nevoie de `REDIACC_ALLOW_GRAND_REPO`, ca pentru o autorizare de cale. Pentru un fork nu este nevoie de nimic.

Un fork moștenește limitele și volumul RAM ale depozitului părinte, deci forkul unui depozit plafonat nu rulează niciodată fără plafon.

## Volum RAM

`--ram-volume 8G` îi dă depozitului un disc RAM în `.ram`, în interiorul montării. Containerele pot monta o cale din el ca pe orice altă cale a depozitului, de exemplu `./.ram/data:/var/lib/data`.

Paginile lui se numără în plafonul de memorie, deci plafonul trebuie să rămână cu cel puțin 1 GB peste dimensiunea volumului. `--memory-max 10G --ram-volume 8G` este acceptat, iar `--memory-max 8G --ram-volume 8G` este refuzat.

| Eveniment | Ce se pierde |
|---|---|
| `repo down --unmount`, repornire planificată | Tot ce nu a salvat `down()` |
| Cădere, pană de curent, repornire neplanificată | Tot ce s-a schimbat de la ultimul `down()` |
| Backup sau fork | Volumul nu face parte din imagine. Funcția `up()` a unui fork restaurează din ultima salvare a depozitului părinte |

Cât timp volumul este montat, `up()` și `down()` primesc `REDIACC_RAM_DIR`. Modelul recomandat: în `up()`, restaurați datele salvate în `$REDIACC_RAM_DIR` numai când lipsește `$REDIACC_RAM_DIR/.restored`, apoi creați acest marcaj. În `down()`, opriți serviciile, apoi copiați datele într-un director de salvare din depozit.

## Traficul de ieșire al unui fork

`--egress <policy>` stabilește la ce poate ajunge un fork în rețea: `none`, `registry`, `open` sau o listă de gazde separate prin virgulă. `--egress-shells bound|exempt` alege dacă shell-urile din terminal și VS Code respectă această politică.

## Pagini conexe

- [Depozite](/ro/docs/repositories)
- [Stocarea și dimensionarea depozitelor](/ro/docs/repositories-storage)
- [Servicii](/ro/docs/services)
