---
title: "Delta perkėlimas (push ir pull)"
description: "Perkelkite tarp įrenginių tik pakeistus saugyklos blokus, naudodami abiejose pusėse esančią nekeičiamą bazę."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.2
language: lt
sourceHash: "d8c930220364651e"
---

# Delta perkėlimas (push ir pull)

Kai dviejuose įrenginiuose yra ta pati nekeičiama bazė, `rdc repo push` ir `rdc repo pull` perkelia tik pakeistus blokus, o ne visą šifruotą atvaizdą. 1 GB saugykla su keliais pakeistais blokais perduodama vos keliais megabaitais.

## Automatinis delta perkėlimas

Įprastu atveju jokios parinkties nereikia. Po viso atvaizdo perdavimo su push CLI išsaugo nusiųstą atvaizdą kaip nekeičiamą bazę abiejuose įrenginiuose ir tai užregistruoja. Kitas tos saugyklos push siunčia tik skirtumą.

```bash
rdc repo push my-app:work --to backup-1    # first push: full transfer, keeps a base
rdc repo push my-app:work --to backup-1    # later pushes: changed blocks only
```

Norint iš naujo nusiųsti visą jau esančią atšaką, reikia `--force`, nes taip pakeičiamas visas atvaizdas.

## Konkrečios bazės nurodymas

```bash
rdc repo push my-app:work --to backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --force
```

- `--delta-base <guid>` nurodo nekeičiamą įrašą (commit), esantį abiejuose įrenginiuose. Jis abiejose pusėse turi būti vienodas, o tai garantuoja commit arba `--immutable` atšaka.
- `--strategy <auto|physical|shared>` nustato, kaip aptinkami pakeisti blokai. `auto` tinka beveik visais atvejais.
- `pull --force` perrašo esamą vietinę saugyklą.

## Apribojimai

- Delta perkėlimas veikia tik tarp įrenginių. Siunčiant į debesijos objektų duomenų saugyklą visada perduodamas visas atvaizdas.
- Bazė turi būti abiejuose įrenginiuose ir sutapti baitas į baitą.

Pavyzdinį vykdymą rasite [delta perkėlimo pamokoje](/lt/docs/tutorial-delta-transfer).

## Susiję puslapiai

- [Šakojimas kaip su Git](/lt/docs/repo-branching)
- [Saugyklos perkėlimas](/lt/docs/repositories-migrate)
