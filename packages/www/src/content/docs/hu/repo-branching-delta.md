---
title: "Delta push és pull"
description: "Vigye át egy adattárnak csak a megváltozott blokkjait a gépek között, egy mindkét oldalon meglévő, nem módosítható alap segítségével."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.2
language: hu
sourceHash: "d8c930220364651e"
---

# Delta push és pull

Ha ugyanaz a nem módosítható alap két gépen is megvan, az `rdc repo push` és az `rdc repo pull` a teljes titkosított lemezkép helyett csak a megváltozott blokkokat mozgatja. Egy 1 GB-os, néhány megváltozott blokkot tartalmazó adattár átvitele megabájtokban mérhető.

## Automatikus delta

Normál esetben nem kell kapcsoló. Teljes push után a CLI a feltöltött lemezképet mindkét gépen nem módosítható alapként megtartja és feljegyzi. Az adattár következő push művelete már csak a deltát küldi el.

```bash
rdc repo push my-app:work --to backup-1    # first push: full transfer, keeps a base
rdc repo push my-app:work --to backup-1    # later pushes: changed blocks only
```

Egy meglévő fork teljes újbóli feltöltéséhez `--force` szükséges, mert ez a teljes lemezképet lecseréli.

## Alap rögzítése

```bash
rdc repo push my-app:work --to backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --force
```

- A `--delta-base <guid>` egy mindkét gépen meglévő, nem módosítható commitot nevez meg. Mindkét oldalon azonosnak kell lennie, amit egy commit vagy egy `--immutable` fork garantál.
- A `--strategy <auto|physical|shared>` szabályozza, hogyan észleli a megváltozott blokkokat. Az `auto` szinte minden esetben megfelelő.
- A `pull --force` felülír egy meglévő helyi adattárat.

## Korlátok

- A delta-átvitel csak gépek között működik. A felhőbeli objektumtárba küldött push mindig a teljes lemezképet küldi.
- Az alapnak mindkét gépen meg kell lennie, bájtra azonos tartalommal.

Végigvezetett példa: [Delta-átvitel (oktatóanyag)](/hu/docs/tutorial-delta-transfer).

## Kapcsolódó oldalak

- [Git-szerű elágaztatás](/hu/docs/repo-branching)
- [Adattár átköltöztetése](/hu/docs/repositories-migrate)
