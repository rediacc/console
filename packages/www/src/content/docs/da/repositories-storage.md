---
title: "Lagerplads og størrelse for repositories"
description: "Ændr størrelsen på et repository, giv frigjort plads tilbage til puljen med trim, og lad maskinen udvide og trimme repositories automatisk."
category: "Guides"
tags:
  - repositories
  - storage
subcategory: workloads
order: 4.1
language: da
sourceHash: "b29fc2faf638eb21"
---

# Lagerplads og størrelse for repositories

Et repositorys størrelse er et maksimum, ikke en tildeling: repositoryet bruger kun plads i datastoren til data, der faktisk er skrevet. Tre værktøjer styrer det: resize til maksimum, trim til at give frigjorte blokke tilbage til puljen og en størrelsespolitik, der gør begge dele automatisk.

## Ændr størrelsen

```bash
rdc repo expand my-app --size 5G    # online, grow-only, zero downtime
rdc repo resize my-app --size 20G   # offline, grow or shrink
```

`repo expand` virker, mens repositoryet er monteret, og kan ikke formindske det. `repo resize` kræver, at repositoryet først afmonteres (`rdc repo down my-app --unmount`).

## Frigør plads med trim

Når du sletter filer inde i et repository, frigøres pladsen kun for det repository. `repo trim` giver de blokke tilbage til den fælles datastorepulje, online og uden nedetid.

```bash
rdc repo trim -m server-1                  # every mounted repository plus the datastore
rdc repo trim my-app                       # one repository
rdc repo trim -m server-1 --report-only    # show reclaimable space, trim nothing
rdc repo trim -m server-1 --docker         # also clear stopped containers, dangling images and build cache
```

- Et repository under en aktiv sikkerhedskopiering springes over og rapporteres, fordi sikkerhedskopien stadig henviser til dets blokke.
- En ny trim lige efter den første melder 0 bytes. Det er forventet.
- `--docker` fjerner aldrig taggede images. `--docker-volumes` fjerner også ubrugte volumener, hvilket sletter data, og findes kun i CLI'en. `--docker` kører også under en sikkerhedskopiering.

Vil du rydde grundigere op i et repositorys Docker-lager, så brug `rdc repo prune` (en prøvekørsel, indtil du angiver `--apply`).

## Automatisk størrelsespolitik

En politik slår online autoudvidelse og planlagte trim til. Maskinen anvender politikkerne med få minutters mellemrum.

```bash
rdc repo policy set -m server-1 --auto-trim true                       # machine-wide default
rdc repo policy set my-app --auto-grow true --max-quota 50G            # per repository
rdc repo policy get my-app                                             # stored and effective policy
```

| Flag | Betydning | Standard |
|---|---|---|
| `--auto-grow` | Udvid online, når filsystemet passerer tærsklen | fra |
| `--max-quota` | Loft for autoudvidelse. Påkrævet med `--auto-grow`: når du angiver det, giver du samtykke til at overallokere puljen | ingen |
| `--grow-threshold` | Procentandel af filsystemet i brug, der udløser en udvidelse | 85 |
| `--grow-step` | Vækst pr. trin: absolut (`10G`) eller en procentdel (`20%`) | 20% |
| `--grow-when-free-bytes` | Udvid også, når den ledige plads kommer under denne størrelse | fra |
| `--auto-trim` | Kør planlagte trim | fra |
| `--trim-interval` | Mindste antal timer mellem trim | 24 |

Værn:

- Autoudvidelse afvises, når puljens ledige plads er under en reserve.
- Autoudvidelse venter mellem to udvidelser af samme repository og går aldrig over `--max-quota`.
- Intet formindskes automatisk. Vil du sænke maksimum, skal du selv køre `repo resize`, mens repositoryet er afmonteret.
- En indstilling pr. repository tilsidesætter maskinens standard, og en gentaget `policy set` ændrer kun de angivne flag.

Den samme kommando indstiller [ressourcegrænser](/da/docs/repositories-limits).

## Relateret

- [Repositories](/da/docs/repositories)
- [Oprydning](/da/docs/pruning)
- [Overvågning](/da/docs/monitoring)
