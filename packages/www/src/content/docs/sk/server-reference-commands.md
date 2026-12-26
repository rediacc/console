---
title: "Referencia servera: príkazy"
description: "Príkazy rdc pre repozitáre, compose, démony, proxy, stav, kontrolné body a údržbu na serveri a niekoľko príkazov spúšťaných priamo na serveri."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3.1
language: sk
sourceHash: "7cddf6671a5237c9"
---

# Referencia servera: príkazy

Na každú úlohu na serveri existuje príkaz `rdc`, ktorý sa spúšťa z vašej pracovnej stanice, postará sa o prihlasovacie údaje a určí stroj. Niekoľko príkazov sa spúšťa priamo na serveri, v Rediaccfile alebo v root shelli otvorenom cez `rdc term connect`. Všetky prepínače zobrazíte pridaním `--help` k príkazu. Pracovné postupy nájdete v [Referencii servera](/sk/docs/server-reference).

## Repozitáre

| Úloha | Príkaz |
|---|---|
| Zoznam | `rdc repo list -m server-1` |
| Podrobnosti | `rdc repo status my-app` |
| Vytvorenie | `rdc repo create my-app -m server-1 --size 2G` |
| Spustenie (pripojenie, potom `up()`) | `rdc repo up my-app` |
| Zastavenie (`down()`) | `rdc repo down my-app` |
| Fork (hotový za sekundy pri akejkoľvek veľkosti) | `rdc repo fork my-app --tag {tag}` |
| Zväčšenie za behu | `rdc repo expand my-app --size 4G` |
| Odstránenie so všetkými údajmi | `rdc repo delete my-app` |

## Compose a Docker

V Rediaccfile funkcie `up()` a `down()` spúšťajú a zastavujú služby príkazom `renet compose`, čo je príkaz agenta Rediacc na serveri:

```bash
renet compose -- up -d
renet compose -- down
```

Z pracovnej stanice čítajte záznamy a spúšťajte príkazy v kontajneri cez `rdc`:

```bash
rdc repo logs my-app -c {container}
rdc repo exec my-app -c {container} -- ps aux
```

Compose spúšťajte z priečinka, v ktorom je `docker-compose.yml`.

## Stav

```bash
rdc machine status server-1        # system, repositories, containers and services
rdc repo list -m server-1          # repositories with status and disk usage
rdc repo status my-app             # one repository: mount, daemon, containers, disk
```

## Démony

Každý repozitár má vlastného démona Docker, ktorý sa spúšťa a zastavuje spolu s repozitárom:

```bash
rdc repo status my-app             # is the daemon running
rdc repo health my-app             # run the repository's health checks
rdc repo repair my-app             # run its repair steps, then check again
```

## Proxy

```bash
rdc machine infra show server-1    # proxy, DNS and certificate configuration
rdc machine infra push server-1    # apply it to the machine
```

Na serveri informujú `sudo renet proxy status`, `sudo renet proxy routes` a `sudo renet proxy health` o proxy, jej trasách a ich stave. Trasy vznikajú zo štítkov kontajnerov. Pozrite si [Sieť](/sk/docs/networking).

## Kontrolné body

Kontrolný bod uloží stav bežiacich kontajnerov, takže fork alebo obnovenie môže pokračovať tam, kde boli. Vytvoríte ho pri forkovaní:

```bash
rdc repo fork my-app --tag {tag} --checkpoint
```

Fork obnoví uložené procesy pri prvom `rdc repo up`. Obraz pamäte sa obnoví len vtedy, keď na disku od jeho vytvorenia nič nebežalo. Inak sa aplikácia spustí zo svojho disku a rdc to oznámi. Pozrite si [Pravidlá migrácie za behu](/sk/docs/rules-of-rediacc-criu).

## Zálohy

Používajte `rdc backup snapshot` a `rdc repo push` alebo `rdc repo pull`. Postarajú sa o prihlasovacie údaje aj o určenie stroja. Pozrite si [Zálohovanie a obnovenie](/sk/docs/backup-restore).

## Údržba

```bash
rdc machine prune server-1 --dry-run   # preview leftover resources
rdc machine prune server-1             # remove them
rdc datastore list server-1            # datastores on the machine
rdc datastore status <datastore>       # one datastore: usage, repositories, snapshots
rdc repo trim -m server-1              # return freed space to the datastore
rdc machine repair server-1            # run the safe fixes for health findings
```

## Sandbox súborového systému

Relácie shellu otvorené do repozitára cez `rdc term connect my-app` alebo `rdc vscode connect my-app` sú obmedzené na súbory daného repozitára. Obmedzenie uplatňuje server a netreba nič nastavovať.

## Hub

`renet hub` inštaluje a spravuje na serveri prostredia pre jednotlivých používateľov. Pozrite si [Hub](/sk/docs/hub).

## Súvisiace

- [Referencia servera](/sk/docs/server-reference)
- [Referencia servera: úložisko](/sk/docs/server-reference-storage)
- [CLI a serverový agent](/sk/docs/cli-and-server-agent)
