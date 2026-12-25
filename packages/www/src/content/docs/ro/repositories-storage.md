---
title: "Stocarea și dimensionarea depozitelor"
description: "Redimensionați un depozit, returnați în pool spațiul eliberat cu trim și lăsați sistemul să mărească automat depozitele și să ruleze trim."
category: "Guides"
tags:
  - repositories
  - storage
subcategory: workloads
order: 4.1
language: ro
sourceHash: "b29fc2faf638eb21"
---

# Stocarea și dimensionarea depozitelor

Dimensiunea unui depozit este un maxim, nu o alocare: depozitul folosește spațiu în datastore numai pentru datele scrise efectiv. Trei instrumente o gestionează: redimensionarea pentru maxim, trim pentru a returna în pool blocurile eliberate și o politică de dimensiune care le face pe amândouă automat.

## Redimensionare

```bash
rdc repo expand my-app --size 5G    # online, grow-only, zero downtime
rdc repo resize my-app --size 20G   # offline, grow or shrink
```

`repo expand` funcționează cât timp depozitul este montat și nu poate micșora. `repo resize` cere ca depozitul să fie mai întâi demontat (`rdc repo down my-app --unmount`).

## Recuperarea spațiului cu trim

Ștergerea fișierelor dintr-un depozit eliberează spațiu numai pentru acel depozit. `repo trim` returnează acele blocuri în poolul partajat al datastore-ului, online și fără indisponibilitate.

```bash
rdc repo trim -m server-1                  # every mounted repository plus the datastore
rdc repo trim my-app                       # one repository
rdc repo trim -m server-1 --report-only    # show reclaimable space, trim nothing
rdc repo trim -m server-1 --docker         # also clear stopped containers, dangling images and build cache
```

- Un depozit cu un backup în curs este sărit și raportat, pentru că backupul îi folosește încă blocurile.
- Un al doilea trim imediat după primul raportează 0 octeți. Este de așteptat.
- `--docker` nu elimină niciodată imaginile cu etichetă. `--docker-volumes` elimină și volumele nefolosite, ceea ce șterge date, și este disponibilă numai din CLI. `--docker` rulează și în timpul unui backup.

Pentru o curățare mai amănunțită a stocării Docker a unui depozit, folosiți `rdc repo prune` (doar simulare până adăugați `--apply`).

## Politică automată de dimensiune

O politică activează mărirea automată online și operațiile trim programate. Sistemul aplică politicile la fiecare câteva minute.

```bash
rdc repo policy set -m server-1 --auto-trim true                       # machine-wide default
rdc repo policy set my-app --auto-grow true --max-quota 50G            # per repository
rdc repo policy get my-app                                             # stored and effective policy
```

| Opțiune | Semnificație | Implicit |
|---|---|---|
| `--auto-grow` | Mărește online când sistemul de fișiere depășește pragul | off |
| `--max-quota` | Plafonul măririi automate. Obligatoriu cu `--auto-grow`: stabilirea lui înseamnă că acceptați supraalocarea poolului | niciunul |
| `--grow-threshold` | Procentul ocupat din sistemul de fișiere care declanșează o mărire | 85 |
| `--grow-step` | Creșterea la fiecare pas: absolută (`10G`) sau procentuală (`20%`) | 20% |
| `--grow-when-free-bytes` | Mărește și când spațiul liber scade sub această valoare | off |
| `--auto-trim` | Rulează operații trim programate | off |
| `--trim-interval` | Numărul minim de ore între două operații trim | 24 |

Măsuri de protecție:

- Mărirea automată este refuzată când spațiul liber din pool este sub o rezervă.
- Mărirea automată așteaptă între două măriri ale aceluiași depozit și nu depășește niciodată `--max-quota`.
- Nimic nu se micșorează automat. Reducerea maximului rămâne un `repo resize` manual, cu depozitul demontat.
- O setare pe depozit are prioritate față de valoarea implicită a sistemului, iar un `policy set` repetat schimbă numai opțiunile transmise.

Aceeași comandă stabilește și [limitele de resurse](/ro/docs/repositories-limits).

## Pagini conexe

- [Depozite](/ro/docs/repositories)
- [Curățare](/ro/docs/pruning)
- [Monitorizare](/ro/docs/monitoring)
