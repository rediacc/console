---
title: "Referenca za poslužitelj: naredbe"
description: "Naredbe rdc za repozitorije, compose, daemone, proxy, status, kontrolne točke i održavanje na poslužitelju te nekoliko naredbi koje se pokreću na samom poslužitelju."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3.1
language: hr
sourceHash: "7cddf6671a5237c9"
---

# Referenca za poslužitelj: naredbe

Za svaki zadatak na poslužitelju postoji `rdc` naredba koja se pokreće s radne stanice, upravlja vjerodajnicama i pronalazi stroj. Nekoliko se naredbi pokreće na samom poslužitelju, u datoteci Rediaccfile ili u root ljusci otvorenoj s `rdc term connect`. Sve zastavice neke naredbe prikazuje `--help`. Za radne tijekove pogledajte [Referenca za poslužitelj](/hr/docs/server-reference).

## Repozitoriji

| Zadatak | Naredba |
|---|---|
| Popis | `rdc repo list -m server-1` |
| Pojedinosti | `rdc repo status my-app` |
| Stvaranje | `rdc repo create my-app -m server-1 --size 2G` |
| Pokretanje (montiranje, zatim `up()`) | `rdc repo up my-app` |
| Zaustavljanje (`down()`) | `rdc repo down my-app` |
| Fork (spreman za nekoliko sekundi, bez obzira na veličinu) | `rdc repo fork my-app --tag {tag}` |
| Povećanje tijekom rada | `rdc repo expand my-app --size 4G` |
| Brisanje sa svim podacima | `rdc repo delete my-app` |

## Compose i Docker

U datoteci Rediaccfile `up()` i `down()` pokreću i zaustavljaju usluge pomoću `renet compose`, naredbe Rediacc agenta na poslužitelju:

```bash
renet compose -- up -d
renet compose -- down
```

S radne stanice čitajte dnevnike i pokrećite naredbe u spremniku s `rdc`:

```bash
rdc repo logs my-app -c {container}
rdc repo exec my-app -c {container} -- ps aux
```

Compose pokrećite iz direktorija koji sadrži `docker-compose.yml`.

## Status

```bash
rdc machine status server-1        # system, repositories, containers and services
rdc repo list -m server-1          # repositories with status and disk usage
rdc repo status my-app             # one repository: mount, daemon, containers, disk
```

## Daemoni

Svaki repozitorij ima vlastiti Docker daemon, koji se pokreće i zaustavlja zajedno s repozitorijem:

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

Na poslužitelju `sudo renet proxy status`, `sudo renet proxy routes` i `sudo renet proxy health` prikazuju proxy, njegove rute i njihovu ispravnost. Rute nastaju iz oznaka spremnika. Pogledajte [Umrežavanje](/hr/docs/networking).

## Kontrolne točke

Kontrolna točka sprema stanje pokrenutih spremnika, pa ih fork ili obnova mogu nastaviti ondje gdje su stali. Snimite je pri forkanju:

```bash
rdc repo fork my-app --tag {tag} --checkpoint
```

Fork nastavlja spremljene procese pri svojem prvom `rdc repo up`. Slika memorije obnavlja se samo ako na disku ništa nije radilo otkad je snimljena. Inače se aplikacija pokreće sa svojeg diska, a rdc to javlja. Pogledajte [Pravila za migraciju uživo](/hr/docs/rules-of-rediacc-criu).

## Sigurnosne kopije

Koristite `rdc backup snapshot` i `rdc repo push` ili `rdc repo pull`. Te naredbe upravljaju vjerodajnicama i pronalaze stroj. Pogledajte [Sigurnosno kopiranje i obnova](/hr/docs/backup-restore).

## Održavanje

```bash
rdc machine prune server-1 --dry-run   # preview leftover resources
rdc machine prune server-1             # remove them
rdc datastore list server-1            # datastores on the machine
rdc datastore status <datastore>       # one datastore: usage, repositories, snapshots
rdc repo trim -m server-1              # return freed space to the datastore
rdc machine repair server-1            # run the safe fixes for health findings
```

## Sandbox datotečnog sustava

Sesije ljuske otvorene u repozitoriju, s `rdc term connect my-app` ili `rdc vscode connect my-app`, ograničene su na datoteke tog repozitorija. Ograničenje primjenjuje poslužitelj i ne treba ništa konfigurirati.

## Hub

`renet hub` instalira okruženja po korisniku na poslužitelju i upravlja njima. Pogledajte [Hub](/hr/docs/hub).

## Povezano

- [Referenca za poslužitelj](/hr/docs/server-reference)
- [Referenca za poslužitelj: pohrana](/hr/docs/server-reference-storage)
- [CLI i agent na poslužitelju](/hr/docs/cli-and-server-agent)
