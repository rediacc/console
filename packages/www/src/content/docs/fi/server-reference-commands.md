---
title: "Palvelinviite: komennot"
description: "rdc-komennot palvelimen säilöille, composelle, daemoneille, välityspalvelimelle, tilalle, tarkistuspisteille ja ylläpidolle sekä muutama itse palvelimella ajettava komento."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3.1
language: fi
sourceHash: "7cddf6671a5237c9"
---

# Palvelinviite: komennot

Jokaiselle palvelintehtävälle on `rdc`-komento, joka ajetaan työasemalta, hoitaa tunnistetiedot ja selvittää koneen. Muutama komento ajetaan itse palvelimella, Rediaccfilen sisällä tai pääkäyttäjän komentotulkissa, joka avataan komennolla `rdc term connect`. Näet komennon kaikki valitsimet, kun ajat sen valitsimella `--help`. Työnkulut kuvataan sivulla [Palvelinviite](/fi/docs/server-reference).

## Säilöt

| Tehtävä | Komento |
|---|---|
| Luettelo | `rdc repo list -m server-1` |
| Tiedot | `rdc repo status my-app` |
| Luo | `rdc repo create my-app -m server-1 --size 2G` |
| Käynnistä (liitä, sitten `up()`) | `rdc repo up my-app` |
| Pysäytä (`down()`) | `rdc repo down my-app` |
| Haarauta (valmis sekunneissa koosta riippumatta) | `rdc repo fork my-app --tag {tag}` |
| Kasvata käytön aikana | `rdc repo expand my-app --size 4G` |
| Poista kaikkine tietoineen | `rdc repo delete my-app` |

## Compose ja Docker

Rediaccfilen sisällä `up()` ja `down()` käynnistävät ja pysäyttävät palvelut komennolla `renet compose`, joka on palvelimen Rediacc-agentin komento:

```bash
renet compose -- up -d
renet compose -- down
```

Työasemalta voit lukea lokeja ja ajaa komentoja kontissa `rdc`:llä:

```bash
rdc repo logs my-app -c {container}
rdc repo exec my-app -c {container} -- ps aux
```

Aja compose hakemistosta, jossa `docker-compose.yml` on.

## Tila

```bash
rdc machine status server-1        # system, repositories, containers and services
rdc repo list -m server-1          # repositories with status and disk usage
rdc repo status my-app             # one repository: mount, daemon, containers, disk
```

## Daemonit

Jokaisella säilöllä on oma Docker-daemon, joka käynnistyy ja pysähtyy säilön mukana:

```bash
rdc repo status my-app             # is the daemon running
rdc repo health my-app             # run the repository's health checks
rdc repo repair my-app             # run its repair steps, then check again
```

## Välityspalvelin

```bash
rdc machine infra show server-1    # proxy, DNS and certificate configuration
rdc machine infra push server-1    # apply it to the machine
```

Palvelimella `sudo renet proxy status`, `sudo renet proxy routes` ja `sudo renet proxy health` raportoivat välityspalvelimen, sen reitit ja niiden kunnon. Reitit tulevat konttien labeleista. Katso [Verkko](/fi/docs/networking).

## Tarkistuspisteet

Tarkistuspiste tallentaa käynnissä olevien konttien tilan, joten haarauma tai palautus voi jatkaa niitä siitä, mihin ne jäivät. Ota tarkistuspiste haarautuksen yhteydessä:

```bash
rdc repo fork my-app --tag {tag} --checkpoint
```

Haarauma jatkaa tallennettuja prosesseja ensimmäisellä `rdc repo up` -komennollaan. Muistivedos palautetaan vain, jos levyllä ei ole ajettu mitään sen ottamisen jälkeen. Muuten sovellus käynnistyy levyltään, ja rdc ilmoittaa siitä. Katso [Live-migraation säännöt](/fi/docs/rules-of-rediacc-criu).

## Varmuuskopiot

Käytä komentoja `rdc backup snapshot` sekä `rdc repo push` tai `rdc repo pull`. Ne hoitavat tunnistetiedot ja koneen selvittämisen. Katso [Varmuuskopiointi ja palautus](/fi/docs/backup-restore).

## Ylläpito

```bash
rdc machine prune server-1 --dry-run   # preview leftover resources
rdc machine prune server-1             # remove them
rdc datastore list server-1            # datastores on the machine
rdc datastore status <datastore>       # one datastore: usage, repositories, snapshots
rdc repo trim -m server-1              # return freed space to the datastore
rdc machine repair server-1            # run the safe fixes for health findings
```

## Tiedostojärjestelmän hiekkalaatikko

Säilöön avatut komentotulkki-istunnot, komennolla `rdc term connect my-app` tai `rdc vscode connect my-app`, on rajattu kyseisen säilön tiedostoihin. Palvelin tekee rajauksen, eikä mitään tarvitse määrittää.

## Hub

`renet hub` asentaa ja hallinnoi käyttäjäkohtaisia ympäristöjä palvelimella. Katso [Hub](/fi/docs/hub).

## Aiheeseen liittyvää

- [Palvelinviite](/fi/docs/server-reference)
- [Palvelinviite: tallennustila](/fi/docs/server-reference-storage)
- [CLI ja palvelinagentti](/fi/docs/cli-and-server-agent)
