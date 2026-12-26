---
title: "Hoidla salvestus ja suuruse määramine"
description: "Muuda hoidla suurust, anna vabanenud ruum trimmiga kogumisse tagasi ning lase masinal hoidlaid automaatselt kasvatada ja trimmida."
category: "Guides"
tags:
  - repositories
  - storage
subcategory: workloads
order: 4.1
language: et
sourceHash: "b29fc2faf638eb21"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Hoidla salvestus ja suuruse määramine

Hoidla suurus on maksimum, mitte eraldus: hoidla kasutab andmehoidla ruumi ainult tegelikult kirjutatud andmete jaoks. Seda haldab kolm tööriista: suuruse muutmine maksimumi jaoks, trim vabanenud plokkide kogumisse tagasi andmiseks ja suuruspoliitika, mis teeb mõlemat automaatselt.

## Suuruse muutmine

```bash
rdc repo expand my-app --size 5G    # online, grow-only, zero downtime
rdc repo resize my-app --size 20G   # offline, grow or shrink
```

`repo expand` töötab, kui hoidla on haagitud, ja ei saa kahandada. `repo resize` vajab hoidla esmalt lahtihaagitud (`rdc repo down my-app --unmount`).

## Ruumi tagasinõudmine trimmiga

Failide kustutamine hoidla sees vabastab ruumi ainult sellele hoidlale. `repo trim` annab need plokid tagasi jagatud andmehoidla kogumisse, võrgus ja ilma seisakuta.

```bash
rdc repo trim -m server-1                  # every mounted repository plus the datastore
rdc repo trim my-app                       # one repository
rdc repo trim -m server-1 --report-only    # show reclaimable space, trim nothing
rdc repo trim -m server-1 --docker         # also clear stopped containers, dangling images and build cache
```

- Aktiivse varukoopiaga hoidla jäetakse vahele ja sellest teatatakse, sest varukoopia viitab endiselt selle plokkidele.
- Teine trim kohe pärast esimest teatab 0 baiti. See on ootuspärane.
- `--docker` ei eemalda kunagi sildistatud tõmmiseid. `--docker-volumes` eemaldab ka kasutamata köited, mis kustutab andmeid, ja on saadaval ainult CLI-st. `--docker` töötab ka varukoopia ajal.

Hoidla Dockeri salvestuse sügavamaks puhastamiseks kasuta `rdc repo prune` (kuivkäivitus kuni `--apply`).

## Automaatne suuruspoliitika

Poliitika lubab võrgus automaatset kasvu ja ajastatud trimme. Masin rakendab poliitikaid iga mõne minuti järel.

```bash
rdc repo policy set -m server-1 --auto-trim true                       # machine-wide default
rdc repo policy set my-app --auto-grow true --max-quota 50G            # per repository
rdc repo policy get my-app                                             # stored and effective policy
```

| Lipp | Tähendus | Vaikimisi |
|---|---|---|
| `--auto-grow` | Kasva võrgus, kui failisüsteem ületab läve | väljas |
| `--max-quota` | Automaatse kasvu lagi. Nõutav koos `--auto-grow`: selle seadmine on nõusolek kogumit üle eraldada | puudub |
| `--grow-threshold` | Failisüsteemi kasutatud protsent, mis käivitab kasvu | 85 |
| `--grow-step` | Kasv sammu kohta: absoluutne (`10G`) või protsent (`20%`) | 20% |
| `--grow-when-free-bytes` | Kasva ka siis, kui vaba ruum langeb sellest suurusest allapoole | väljas |
| `--auto-trim` | Käivita ajastatud trimme | väljas |
| `--trim-interval` | Minimaalne tundide arv trimmide vahel | 24 |

Kaitsemeetmed:

- Automaatne kasv keeldub, kui kogumi vaba ruum on reservist väiksem.
- Automaatne kasv ootab sama hoidla kahe kasvu vahel ega ületa kunagi `--max-quota`.
- Midagi ei kahandata automaatselt. Maksimumi vähendamine jääb käsitsi tehtavaks `repo resize`-ks lahtihaagitud hoidlaga.
- Hoidlapõhine säte kirjutab masinaülese vaikeväärtuse üle ja korduv `policy set` muudab ainult antud lippe.

Sama käsk seab [ressursipiirangud](/et/docs/repositories-limits).

## Seotud

- [Repositooriumid](/et/docs/repositories)
- [Kärpimine](/et/docs/pruning)
- [Jälgimine](/et/docs/monitoring)
