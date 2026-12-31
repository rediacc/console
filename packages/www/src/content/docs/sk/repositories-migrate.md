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
sourceHash: "9445679630ce338f"
sourceCommit: "066bfd20c3710a2d70a311a0d2b8753c08c25ea8"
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

Aplikácia sa presúva spolu so svojimi forkami. Najprv sa všetky skopírujú, kým bežia. Potom sa každý z nich samostatne zastaví, presunie a spustí, aplikácia ako prvá. Keď je disk zašifrovaný a v konfigurácii k nemu nie je heslo, vyžiada sa heslo skôr, než sa čokoľvek skopíruje.

Oba stroje potrebujú verziu Rediacc, ktorá tento presun podporuje. Keď má niektorý staršiu verziu, nič sa neskopíruje a príkaz uvedie stroj, ktorý treba aktualizovať: `rdc machine setup <machine>`.

## Starý disk

Starý stroj uchováva disk každej aplikácie aspoň 7 dní od jej spustenia na novom stroji. Disk zostáva dlhšie, keď je starý stroj medzitým vypnutý, pretože sa počítajú iba hodiny, keď beží. Nič sa z neho nespúšťa. `rdc repo deleted list` ho zobrazuje aj s termínom, kedy bude najskôr odstránený. S `--keep-source` zostane, kým ho neodstráni človek pri termináli: `rdc repo delete my-app@server-1 --now`.

Ak chcete aplikáciu presunúť späť so všetkým, čo sa odvtedy zapísalo, použite rovnaký príkaz opačným smerom. Dá sa to hneď. Kým starý disk existuje, prenášajú sa iba rozdiely:

```bash
rdc repo migrate my-app --to server-1
```

Starý disk sa pri tom iba číta. Termín jeho odstránenia sa nemení, takže starý stroj má potom dva disky aplikácie: ten, ktorý sa používa, a ten starší. `rdc repo deleted list` uvádza oba. Starší odstráni človek pri termináli príkazom `rdc repo delete my-app@server-1 --old-disk`. Dovtedy sa aplikácia nedá odstrániť ani znova presunúť inam.

Ak chcete prevziať starý disk tak, ako je, bez toho, čo sa zapísalo neskôr, najprv odstráňte aplikáciu na novom stroji, aby sa nové údaje nikdy nezapisovali do dvoch jej kópií súčasne, a potom starý disk obnovte:

```bash
rdc repo delete my-app@server-2
rdc repo undelete my-app@server-1
```

Aplikácia, ktorá má forky, sa v príkaze na odstránenie uvádza aj s tagom, tu `my-app:latest@server-2`.

## Keď sa presun preruší

Príkaz povie, kde je aplikácia a každý fork: na starom stroji, na novom, alebo zastavené na polceste s úplnými údajmi. Pri každej položke je uvedený príkaz, ktorým sa pokračuje. Väčšinou je to znova ten istý `rdc repo migrate`, ktorý sa opýta oboch strojov a pokračuje tam, kde sa presun zastavil. `rdc repo status my-app` uvedie aj presun, ktorý je ešte otvorený, s oboma možnosťami ďalšieho postupu: príkazom, ktorý ho dokončí, a príkazom, ktorým sa ho vzdáte.

Ak sa chcete presunu vzdať, kým je aplikácia ešte na starom stroji, uveďte ten istý cieľ s `--abandon`:

```bash
rdc repo migrate my-app --to server-2 --abandon
```

Aplikácia zostane tam, kde je, a kópia čakajúca na cieľovom stroji sa odstráni. Príkaz tiež povie, čo z aplikácie a jej forkov beží. Prerušený presun nechá zastavené to, čo bolo zastavené už pred ním. Tesne po prerušení môže stroj aplikáciu ešte znova spúšťať: príkaz vtedy požiada o zopakovanie o niekoľko minút. Vzdať sa presunu, ktorý je už ďalej, nemožno: požiadavka sa odmietne a uvedie sa príkaz, ktorý presun dokončí. `--abandon` funguje aj pre aplikáciu, ktorú medzitým niekto odstránil na starom stroji. Vzdať sa takého presunu môže iba človek, a to len dovtedy, kým starý stroj preukazuje, že má stále celý disk.

![Presun repozitára za behu](/img/repo-migrate-flow.svg)

## Prepínače

| Prepínač | Popis |
|---|---|
| `--to <place>` | Cieľový stroj alebo klaster |
| `--provision <provider>` | Najprv vytvorí cieľ u poskytovateľa cloudu, napríklad `hetzner` alebo `linode` |
| `--checkpoint` | V tejto verzii sa neprijíma. Aplikácia sa spustí zo svojho disku |
| `--bwlimit <limit>` | Obmedzenie rýchlosti prenosu, napríklad `12.5M`, `12Mi` alebo `100Mbps` |
| `--skip-dns` | Ponechá DNS záznamy bez zmeny |
| `--keep-source` | Ponechá starý disk, kým ho neodstráni človek. Bez tohto prepínača zmizne najskôr po 7 dňoch |
| `--abandon` | Vzdá sa prerušeného presunu, kým je aplikácia ešte na starom stroji |
| `--delta-base <guid>`, `--strategy <strategy>` | Pokročilé riadenie rozdielového prenosu pri prepnutí. Pozrite si [rozdielový prenos](/sk/docs/repo-branching-delta) |

## Push alebo migrácia

| | `repo push` | `repo migrate` |
|---|---|---|
| Operácia | Kopírovanie | Presun |
| Zdroj potom | Bez zmeny | Zastavený, jeho disk sa uchová aspoň 7 dní, alebo s `--keep-source`, kým ho neodstráni človek |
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
