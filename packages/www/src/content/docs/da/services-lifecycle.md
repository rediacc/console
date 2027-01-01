---
title: "Rediaccfiles livscyklus"
description: "Sundhedstjek, reparationsklasser, timeouts og rækkefølgen ved nedlukning for funktionerne i en Rediaccfile."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.1
language: da
sourceHash: "34c86df1d8a0ed66"
---

# Rediaccfiles livscyklus

Ud over `up()` og `down()` kan en Rediaccfile rapportere repositoryets sundhed og reparere det. Hver funktion har en tidsgrænse, og `down()` får altid mulighed for at blive færdig, før containerne stopper. Det grundlæggende står i [Tjenester](/da/docs/services).

## Sundhed

`health()` melder repositoryets egen tilstand gennem sin exitkode: `0` ok, `1` advarsel, `2` fejl, `75` er stadig ved at varme op (en advarsel). Den køres ved `rdc repo health`, `rdc machine health` og i sundhedskontrollen ved udrulning.

- `health()` i hver Rediaccfile køres, og det værste niveau tæller.
- Et repository, hvor ingen Rediaccfile definerer `health()`, melder, at der intet tjek er, aldrig at det er sundt.
- En timeout er en fejl for `rdc repo health` og `rdc machine health`. Sundhedskontrollen ved udrulning læser den som, at tjenesten stadig varmer op, og prøver igen.

## Reparation

`repair()` køres ved `rdc repo repair` og ved `rdc machine repair` for et repository, hvis `health()` ikke er ok. Den kører kun, når `health()` i dens egen fil ikke er ok, og `health()` køres igen bagefter. En `repair()`, der mislykkes eller får timeout, er en fejl. Et repository, der stadig varmer op, bør lades i fred.

`repair()` modtager `REDIACC_HEALTH_LEVEL` (`warning` eller `error`) og `REDIACC_HEALTH_OUTPUT` (slutningen af outputtet fra `health()`). En kommentarlinje angiver, hvor sikker funktionen er:

```bash
# rediacc:repair class=auto-safe
# rediacc:repair class=auto-with-backup window=only
```

| Klasse | Hvem der kører den |
|---|---|
| `auto-safe` | `rdc machine repair` og `rdc repo repair` kører den af sig selv |
| `auto-with-backup` | Kører kun med `--with-backup`, efter et vellykket snapshot |
| `operator-only` | Aldrig af sig selv. `rdc repo repair` spørger først, medmindre du angiver `--yes`, og `rdc machine repair` kører den aldrig |

En `repair()` uden angivelse er `operator-only`. `window=only` begrænser kørslen til maskinens vedligeholdelsesvindue (se [Overvågning](/da/docs/monitoring#repair)), medmindre `--window-override` angives. Når flere linjer angiver en klasse, gælder den mest restriktive.

## Timeouts

`up()` og `down()` får 10 minutter hver. En Rediaccfile kan hæve en grænse med en kommentarlinje:

```bash
# rediacc:timeout up=20m down=15m backup=120s health=60s repair=10m
```

| Nøgle | Standard | Loft |
|---|---|---|
| `up` | 10 minutter | 60 minutter |
| `down` | 10 minutter | 15 minutter |
| `backup` | 30 sekunder | 300 sekunder |
| `health` | 30 sekunder | 300 sekunder |
| `repair` | 5 minutter | 30 minutter |

Et direktiv kan kun hæve en grænse og holdes inden for sit loft, så et repository ikke kan gøre tiden til `down()` så kort, at den bliver afbrudt. Ukendte nøgler ignoreres med en advarsel. Ved en timeout bliver funktionen bedt om at stoppe, og 10 sekunder senere afbrydes den med tvang.

## Rækkefølgen ved nedlukning

Et repositorys containere stopper ikke, før `down()` er færdig. Det gælder `rdc repo down --unmount`, `machine converge`, en genstart af repositoryets Docker-tjeneste og en nedlukning af værten, og `down()` køres én gang pr. stop.

- Når `down()` får timeout i et forløb, der kræver den først, for eksempel `repo down --unmount`, forbliver containerne kørende. `--force` fortsætter alligevel.
- Når `down()` får timeout under nedlukning af værten eller genstart af en tjeneste, afbrydes den med tvang, og nedlukningen fortsætter.
- Et nedbrud af Docker-daemonen eller værten, eller et strømsvigt, springer `down()` over.

## Relateret

- [Tjenester](/da/docs/services)
- [Autostart og genopretning](/da/docs/autostart-recovery)
- [Overvågning](/da/docs/monitoring)
