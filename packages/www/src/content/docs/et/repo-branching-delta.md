---
title: "Delta-push ja -pull"
description: "Edasta masinate vahel ainult hoidla muutunud plokid, kasutades mõlemas otsas olevat muutumatut alust."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.2
language: et
sourceHash: "1631dbc469c9833a"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# Delta-push ja -pull

Kui kahes masinas on sama muutumatu alus, liigutavad `rdc repo push` ja `rdc repo pull` kogu krüptitud tõmmise asemel ainult muutunud plokke. 1 GB hoidla, milles on paar muutunud plokki, kantakse üle megabaitidega.

## Automaatne delta

Tavajuhul pole lippu vaja. Pärast täielikku pushi hoiab CLI saadetud tõmmist mõlemas masinas muutumatu alusena ja jätab selle meelde. Selle hoidla järgmine push saadab ainult delta.

```bash
rdc repo push my-app:work --to backup-1    # first push: full transfer, keeps a base
rdc repo push my-app:work --to backup-1    # later pushes: changed blocks only
```

Olemasoleva hargnemise täielik uuesti-push vajab lippu `--force`, sest see asendab kogu tõmmise.

## Aluse fikseerimine

```bash
rdc repo push my-app:work --to backup-1 --delta-base 4f3c2a1b9d8e
rdc repo pull my-app:work --from backup-1 --delta-base 4f3c2a1b9d8e
rdc repo pull my-app:work --from backup-1 --force
```

- `--delta-base <guid>` nimetab muutumatu sissekande, mis on olemas mõlemas masinas. See peab mõlemas otsas identne olema, mida tagab sissekanne või `--immutable` hargnemine.
- `--strategy <auto|physical|shared>` juhib, kuidas muutunud plokke tuvastatakse. `auto` sobib peaaegu alati.
- `pull --force` kirjutab olemasoleva kohaliku hoidla üle.

## Piirangud

- Deltaülekanne töötab ainult masinate vahel. Push pilveobjektisalvestusse saadab alati kogu tõmmise.
- Alus peab olema mõlemas masinas olemas ja baidi-baidilt identne.

Läbitöötatud näidet vaata [deltaülekande õpetusest](/et/docs/tutorial-delta-transfer).

## Seotud

- [Git-laadne hargnemine](/et/docs/repo-branching)
- [Hoidla migreerimine](/et/docs/repositories-migrate)
