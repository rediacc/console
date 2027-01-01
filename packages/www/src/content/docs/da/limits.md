---
title: Grænser og kvoter
description: >-
  Reference for de grænser, maksimumværdier og kvoter, der gælder for Rediaccs
  repositories, tjenester, netværk og lagring.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99
language: da
sourceHash: "086b080b3a432228"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
---

# Grænser og kvoter

Denne side samler de grænser, der former en udrulning. Tre er faste og flytter sig ikke med hardwaren: 61 tjenester pr. repository, mindst Linux-kerne 6.1 og Let's Encrypts loft over certifikater pr. domæne. Alt andet er fleksibelt og vokser med maskinen. Tal, der afhænger af planen (repository-størrelse, brugere, repositories, hostet backuplager), står på [prissiden](/da/pricing).

## Tjenester pr. repository

Et repository kører op til **61 tjenester** ad gangen. Hver tjeneste får sin egen private IP-adresse, og adresseblokken for et repository har 61 pladser. Rammer du loftet, tyder det normalt på et problem i arkitekturen: flyt sidecars og overvågningsagenter til et separat repository, eller reducer antallet af uafhængige processer.

## Repositories og forks

Der er intet fast loft over antallet af repositories pr. maskine. Disk, RAM og CPU afgør det:

| Ressource | Virkning |
|---|---|
| Disk | Hvert repository er krypteret og gemt i datastorens pulje, og alle repositories skal kunne være der |
| RAM | Hvert kørende repository starter sin egen Docker-daemon og sine egne containere |
| CPU | Parallel start, sikkerhedskopiering og fork giver midlertidig belastning |

Maskiner med 32 GB RAM og 500 GB lagerplads kører typisk 100 eller flere repositories. Forks har heller ingen grænse. En fork deler uændrede data med sin kilde, har sine egne adresser og sin egen Docker-daemon og bruger kun diskplads til data, der er skrevet efter oprettelsen.

## Datastore og repository-størrelse

Datastoren er en pulje med fast størrelse, der oprettes, når maskinen sættes op. Den vokser aldrig af sig selv.

- Det anbefalede minimum er 50 GB, og maksimum er disken.
- [Udvid puljen](/da/docs/setup-datastore#grow-a-datastore) manuelt. Puljen fra maskinopsætningen vokser, mens den er i brug, en ekstra lokal offline.
- Puljen kræver **Linux-kerne 6.1 eller nyere**.

Hvert repository har en maksimal størrelse, der fastsættes ved oprettelsen, som standard 10 GB. Ændr den manuelt med `rdc repo resize`, eller angiv en [politik for automatisk størrelse](/da/docs/repositories-storage#automatic-size-policy), så maskinen udvider det online op til et udtrykkeligt loft. Kun repositories vokser automatisk, aldrig puljen. Et repository optager kun det, der er skrevet, og [`repo trim`](/da/docs/repositories-storage#reclaim-space-with-trim) giver frigjort plads tilbage til puljen. Kvoterne kan tilsammen blive større end puljen, så hold øje med [rapporten om lagerpladsens tilstand](/da/docs/monitoring#storage-health).

## CLI

| Grænse | Værdi |
|---|---|
| Samtidige `rdc`-kommandoer pr. maskine | Ubegrænset; hver åbner sin egen SSH-forbindelse |
| Parallelle starter af repositories (`repo up --all`) | 3 som standard, angives med `--concurrency` |
| Varighed af en `rdc`-session | Ingen timeout |

## Relateret

- [Porte, ruter og certifikater](/da/docs/limits-networking)
- [Grænser og kvote for sikkerhedskopier](/da/docs/limits-backups)
- [Understøttede systemer og grænser for checkpoint](/da/docs/limits-platform)
- [Systemkrav](/da/docs/requirements)
