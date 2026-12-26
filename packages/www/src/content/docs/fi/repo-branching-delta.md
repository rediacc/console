---
title: "Erotussiirto push- ja pull-komennoilla"
description: "Siirrä koneiden välillä vain säilön muuttuneet lohkot käyttämällä muuttumatonta pohjaa, joka on kummallakin koneella."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.2
language: fi
sourceHash: "d8c930220364651e"
---

# Erotussiirto push- ja pull-komennoilla

Kun sama muuttumaton pohja on kahdella koneella, `rdc repo push` ja `rdc repo pull` siirtävät vain muuttuneet lohkot koko salatun levykuvan sijaan. 1 Gt:n säilö, jossa on muutama muuttunut lohko, siirtyy megatavuina.

## Automaattinen erotussiirto

Tavallisesti mitään valitsinta ei tarvita. Täyden push-siirron jälkeen CLI säilyttää siirretyn levykuvan muuttumattomana pohjana molemmilla koneilla ja kirjaa sen. Saman säilön seuraava push lähettää vain erotuksen.

```bash
rdc repo push my-app:work --to backup-1    # first push: full transfer, keeps a base
rdc repo push my-app:work --to backup-1    # later pushes: changed blocks only
```

Olemassa olevan haarauman täysi uudelleenlähetys vaatii valitsimen `--force`, koska se korvaa koko levykuvan.

## Kiinnitä pohja

```bash
rdc repo push my-app:work --to backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --force
```

- `--delta-base <guid>` nimeää muuttumattoman commitin, joka on molemmilla koneilla. Sen on oltava kummassakin päässä täysin sama, minkä commit tai `--immutable`-haarauma takaa.
- `--strategy <auto|physical|shared>` määrää, miten muuttuneet lohkot tunnistetaan. `auto` on oikea lähes aina.
- `pull --force` korvaa olemassa olevan paikallisen säilön.

## Rajoitukset

- Erotussiirto toimii vain koneiden välillä. Push pilven objektitallennustilaan lähettää aina koko levykuvan.
- Pohjan on oltava molemmilla koneilla ja tavu tavulta samanlainen.

Läpikäyty esimerkki on [erotussiirron opetusohjelmassa](/fi/docs/tutorial-delta-transfer).

## Aiheeseen liittyvää

- [Gitin kaltainen haarautuminen](/fi/docs/repo-branching)
- [Säilön siirtäminen](/fi/docs/repositories-migrate)
