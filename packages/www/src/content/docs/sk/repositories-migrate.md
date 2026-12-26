---
title: "Migrácia repozitára"
description: "Presuňte repozitár na iný stroj s krátkou odstávkou a upracte pozostatky po neúspešných operáciách."
category: "Guides"
tags:
  - repositories
  - operations
subcategory: workloads
order: 4.4
language: sk
sourceHash: "43077971f9f377e3"
---

# Migrácia repozitára

`rdc repo migrate` presunie repozitár z jedného stroja na druhý. Prvá kópia vzniká, kým aplikácia beží. Potom sa aplikácia zastaví, prenesú sa zmeny od prvej kópie a aplikácia sa spustí na novom stroji. Odstávku tvorí vypnutie aplikácie, táto posledná kópia a spustenie na novom stroji, zvyčajne sekundy až niekoľko minút.

```bash
rdc repo migrate my-app@server-1 --to server-2
```

## Ako migrácia prebieha

1. **Predkopírovanie.** Údaje sa prenášajú, kým repozitár ďalej beží na zdroji.
2. **Prepnutie.** Repozitár sa na zdroji zastaví, záverečný prechod synchronizuje zvyšné zmeny a repozitár sa spustí na cieli.
3. **Presmerovanie.** Smerovanie sa nastaví na nový stroj a aktualizuje sa DNS, ak nezadáte `--skip-dns`.

Predvolene sa zdrojové obrazy po úspešnom presune odstránia. Ak si ich chcete ponechať, zadajte `--keep-source`.

![Presun repozitára za behu](/img/repo-migrate-flow.svg)

## Prepínače

| Prepínač | Popis |
|---|---|
| `--to <place>` | Cieľový stroj alebo klaster |
| `--provision <provider>` | Najprv vytvorí cieľ u poskytovateľa cloudu, napríklad `hetzner` alebo `linode` |
| `--checkpoint` | Zatiaľ sa neprijíma. Aplikácia sa na cieli spustí nanovo zo svojho disku |
| `--bwlimit <limit>` | Obmedzenie rýchlosti prenosu, napríklad `12.5M`, `12Mi` alebo `100Mbps` |
| `--skip-dns` | Ponechá DNS záznamy bez zmeny |
| `--keep-source` | Po úspešnom presune ponechá zdrojové obrazy |
| `--delta-base <guid>`, `--strategy <strategy>` | Pokročilé riadenie rozdielového prenosu pri prepnutí. Pozrite si [rozdielový prenos](/sk/docs/repo-branching-delta) |

## Push alebo migrácia

| | `repo push` | `repo migrate` |
|---|---|---|
| Operácia | Kopírovanie | Presun |
| Zdroj potom | Bez zmeny | Odstránený, ak nezadáte `--keep-source` |
| Výpadok | Žiadny | Krátke prepnutie |
| Aktualizácia DNS | Nie | Áno, ak nezadáte `--skip-dns` |
| Typické použitie | Záloha, klon na testovanie | Výmena stroja |

## Upratanie pozostatkov

Po odstránení repozitárov alebo po zotavení z neúspešných operácií môžu zostať osirelé priečinky pripojení a súbory zámkov. Najprv si zobrazte náhľad a potom ich odstráňte:

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Odstránia sa iba zdroje, ku ktorým neexistuje obraz repozitára, a neprázdne priečinky pripojení sa neodstránia nikdy. Všetky možnosti nájdete na stránke [Prečisťovanie](/sk/docs/pruning).

## Súvisiace

- [Repozitáre](/sk/docs/repositories)
- [Tutoriál o migrácii za behu](/sk/docs/tutorial-live-migration)
- [Návod na migráciu](/sk/docs/migration)
