---
title: "Delta nosūtīšana un ielāde"
description: "Pārsūtiet starp ierīcēm tikai mainītos repozitorija blokus, izmantojot nemainīgu bāzi, kas ir abās pusēs."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.2
language: lv
sourceHash: "d8c930220364651e"
---

# Delta nosūtīšana un ielāde

Ja divās ierīcēs ir viena un tā pati nemainīga bāze, `rdc repo push` un `rdc repo pull` pārsūta tikai mainītos blokus, nevis visu šifrēto attēlu. 1 GB repozitorijs ar dažiem mainītiem blokiem tiek pārsūtīts megabaitu apjomā.

## Automātiskā delta

Parasti karodziņš nav vajadzīgs. Pēc pilnas push darbības CLI abās ierīcēs saglabā nosūtīto attēlu kā nemainīgu bāzi un to reģistrē. Nākamā šī repozitorija push darbība nosūta tikai deltu.

```bash
rdc repo push my-app:work --to backup-1    # first push: full transfer, keeps a base
rdc repo push my-app:work --to backup-1    # later pushes: changed blocks only
```

Lai esošu atzarojumu vēlreiz nosūtītu pilnībā, vajadzīgs `--force`, jo tas aizstāj visu attēlu.

## Konkrētas bāzes norādīšana

```bash
rdc repo push my-app:work --to backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --force
```

- `--delta-base <guid>` norāda nemainīgu komitu, kas ir abās ierīcēs. Tam abās pusēs jābūt identiskam, un to garantē komits vai `--immutable` atzarojums.
- `--strategy <auto|physical|shared>` nosaka, kā tiek atrasti mainītie bloki. `auto` der gandrīz visos gadījumos.
- `pull --force` pārraksta esošu lokālo repozitoriju.

## Ierobežojumi

- Delta pārraide darbojas tikai starp ierīcēm. Push uz mākoņa objektu krātuvi vienmēr nosūta pilnu attēlu.
- Bāzei jābūt abās ierīcēs un baitu līmenī identiskai.

Izpildītu piemēru skatiet [delta pārraides pamācībā](/lv/docs/tutorial-delta-transfer).

## Saistītās lapas

- [Zarošana kā Git](/lv/docs/repo-branching)
- [Repozitorija migrēšana](/lv/docs/repositories-migrate)
