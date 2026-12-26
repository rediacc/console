---
title: "Serveri viide: käsud"
description: "rdc käsud hoidlate, compose'i, deemonite, proksi, oleku, kontrollpunktide ja hoolduse jaoks serveris ning need vähesed käsud, mis käivitatakse serveris endas."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3.1
language: et
sourceHash: "7cddf6671a5237c9"
sourceCommit: "e09780fa8ef5736dee6aef61de4e8dffdab3ef64"
---

# Serveri viide: käsud

Igal serveriülesandel on `rdc` käsk, mis käivitatakse töökohast, käsitleb mandaate ja lahendab masina. Mõni käsk käivitatakse serveris endas, Rediaccfile'i sees või käsuga `rdc term connect` avatud root-kestas. Kõigi lippude nägemiseks käivita mis tahes käsk lipuga `--help`. Töövoogude kohta vaata [Serveri viide](/et/docs/server-reference).

## Hoidlad

| Ülesanne | Käsk |
|---|---|
| Loetle | `rdc repo list -m server-1` |
| Üksikasjad | `rdc repo status my-app` |
| Loo | `rdc repo create my-app -m server-1 --size 2G` |
| Käivita (haagi, seejärel `up()`) | `rdc repo up my-app` |
| Peata (`down()`) | `rdc repo down my-app` |
| Hargnemine (valmis sekunditega, olenemata suurusest) | `rdc repo fork my-app --tag {tag}` |
| Kasvata töötades | `rdc repo expand my-app --size 4G` |
| Kustuta koos kõigi andmetega | `rdc repo delete my-app` |

## Compose ja Docker

Rediaccfile'i sees käivitavad ja peatavad `up()` ja `down()` teenused käsuga `renet compose`, mis on serveris töötava Rediacci agendi käsk:

```bash
renet compose -- up -d
renet compose -- down
```

Töökohast loe logisid ja käivita konteineris käske `rdc` abil:

```bash
rdc repo logs my-app -c {container}
rdc repo exec my-app -c {container} -- ps aux
```

Käivita compose kataloogist, mis sisaldab faili `docker-compose.yml`.

## Olek

```bash
rdc machine status server-1        # system, repositories, containers and services
rdc repo list -m server-1          # repositories with status and disk usage
rdc repo status my-app             # one repository: mount, daemon, containers, disk
```

## Deemonid

Igal hoidlal on oma Dockeri deemon, mis käivitub ja peatub koos hoidlaga:

```bash
rdc repo status my-app             # is the daemon running
rdc repo health my-app             # run the repository's health checks
rdc repo repair my-app             # run its repair steps, then check again
```

## Proksi

```bash
rdc machine infra show server-1    # proxy, DNS and certificate configuration
rdc machine infra push server-1    # apply it to the machine
```

Serveris teatavad `sudo renet proxy status`, `sudo renet proxy routes` ja `sudo renet proxy health` proksi, selle marsruutide ja nende tervise kohta. Marsruudid tulevad konteineri siltidest. Vaata [Võrgundus](/et/docs/networking).

## Kontrollpunktid

Kontrollpunkt salvestab töötavate konteinerite oleku, nii et hargnemine või taastamine saab need jätkata sealt, kus need olid. Jäädvusta see hargnemise ajal:

```bash
rdc repo fork my-app --tag {tag} --checkpoint
```

Hargnemine jätkab salvestatud protsesse oma esimesel käsul `rdc repo up`. Mälutõmmis taastatakse ainult siis, kui kettal pole pärast selle tegemist midagi töötanud. Muidu käivitub rakendus oma kettalt ja rdc teatab sellest. Vaata [Reaalajas migratsiooni reeglid](/et/docs/rules-of-rediacc-criu).

## Varukoopiad

Kasuta käske `rdc backup snapshot` ja `rdc repo push` või `rdc repo pull`. Need haldavad mandaate ja masina lahendamist. Vaata [Varundamine ja taastamine](/et/docs/backup-restore).

## Hooldus

```bash
rdc machine prune server-1 --dry-run   # preview leftover resources
rdc machine prune server-1             # remove them
rdc datastore list server-1            # datastores on the machine
rdc datastore status <datastore>       # one datastore: usage, repositories, snapshots
rdc repo trim -m server-1              # return freed space to the datastore
rdc machine repair server-1            # run the safe fixes for health findings
```

## Failisüsteemi liivakast

Hoidlasse avatud kestaseansid, käsuga `rdc term connect my-app` või `rdc vscode connect my-app`, on piiratud selle hoidla failidega. Piirangu rakendab server ja midagi pole vaja seadistada.

## Hub

`renet hub` paigaldab ja haldab serveris kasutajapõhiseid keskkondi. Vaata [Hub](/et/docs/hub).

## Seotud

- [Serveri viide](/et/docs/server-reference)
- [Serveri viide: salvestus](/et/docs/server-reference-storage)
- [CLI ja serveriagent](/et/docs/cli-and-server-agent)
