---
title: "Migrer et repository"
description: "Flyt et repository til en anden maskine med et kort stop, og ryd op efter mislykkede handlinger."
category: "Guides"
tags:
  - repositories
  - operations
subcategory: workloads
order: 4.4
language: da
sourceHash: "43077971f9f377e3"
---

# Migrer et repository

`rdc repo migrate` flytter et repository fra en maskine til en anden. Den første kopi laves, mens appen kører. Derefter stopper appen, ændringerne siden den første kopi følger efter, og appen starter på den nye maskine. Stoppet består af nedlukningen af appen, den sidste kopi og starten på den nye maskine, normalt fra få sekunder til få minutter.

```bash
rdc repo migrate my-app@server-1 --to server-2
```

## Sådan forløber en migrering

1. **Forkopiering.** Data overføres, mens repositoryet fortsat kører på kilden.
2. **Omskiftning.** Repositoryet stopper på kilden, en sidste gennemgang synkroniserer de resterende ændringer, og repositoryet starter på målet.
3. **Skift.** Routingen peger på den nye maskine, og DNS opdateres, medmindre `--skip-dns` er angivet.

Som standard slettes kildens images, når flytningen er lykkedes. Angiv `--keep-source` for at beholde dem.

![Repository Live Migration](/img/repo-migrate-flow.svg)

## Valgmuligheder

| Valgmulighed | Beskrivelse |
|---|---|
| `--to <place>` | Destinationsmaskine eller klynge |
| `--provision <provider>` | Klargør først målet via en cloududbyder, for eksempel `hetzner` eller `linode` |
| `--checkpoint` | Accepteres foreløbig ikke. På målmaskinen starter appen forfra fra sin disk |
| `--bwlimit <limit>` | Loft for overførslen, for eksempel `12.5M`, `12Mi` eller `100Mbps` |
| `--skip-dns` | Lad DNS-posterne være uændrede |
| `--keep-source` | Behold kildens images efter en vellykket flytning |
| `--delta-base <guid>`, `--strategy <strategy>` | Avanceret styring af deltaet ved omskiftningen. Se [delta-overførsel](/da/docs/repo-branching-delta) |

## Push eller migrering

| | `repo push` | `repo migrate` |
|---|---|---|
| Handling | Kopi | Flytning |
| Kilden bagefter | Uændret | Fjernet, medmindre `--keep-source` angives |
| Nedetid | Ingen | Kort omskiftning |
| Opdatering af DNS | Nej | Ja, medmindre `--skip-dns` angives |
| Typisk brug | Sikkerhedskopi, staging-klon | Udskiftning af maskine |

## Ryd op efter rester

Efter sletning af repositories eller mislykkede handlinger kan der ligge forældreløse monteringsmapper og låsefiler tilbage. Se først en forhåndsvisning, og fjern dem derefter:

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Kun ressourcer uden et tilhørende repository-image fjernes, og monteringsmapper, der ikke er tomme, fjernes aldrig. Se [Oprydning med prune](/da/docs/pruning) for alle valgmulighederne.

## Relateret

- [Repositories](/da/docs/repositories)
- [Tutorial om live-migrering](/da/docs/tutorial-live-migration)
- [Migreringsvejledning](/da/docs/migration)
