---
title: "Een repository migreren"
description: "Migreer een repository live naar een andere machine met minimale downtime, en ruim resten op na mislukte bewerkingen."
category: "Guides"
tags:
  - repositories
  - operations
subcategory: workloads
order: 4.4
language: nl
sourceHash: "b5faaa7a5979dccf"
---

# Een repository migreren

`rdc repo migrate` verplaatst een repository van de ene machine naar de andere terwijl deze blijft draaien. De downtime is beperkt tot de laatste synchronisatie, meestal enkele seconden tot een paar minuten, afhankelijk van hoe snel er gegevens worden geschreven.

```bash
rdc repo migrate my-app@server-1 --to server-2
```

## Zo verloopt een migratie

1. **Voorkopie.** De gegevens worden overgezet terwijl de repository op de bron blijft draaien.
2. **Omschakeling.** De repository stopt op de bron, een laatste ronde synchroniseert de resterende wijzigingen, en de repository start op het doel.
3. **Overzetten.** De routering wijst naar de nieuwe machine en DNS wordt bijgewerkt, tenzij `--skip-dns` is opgegeven.

Standaard worden de bronimages verwijderd zodra de verplaatsing is gelukt. Geef `--keep-source` mee om ze te bewaren.

![Repository Live Migration](/img/repo-migrate-flow.svg)

## Opties

| Optie | Beschrijving |
|---|---|
| `--to <place>` | Doelmachine of doelcluster |
| `--provision <provider>` | Eerst het doel inrichten via een cloudprovider, bijvoorbeeld `hetzner` of `linode` |
| `--checkpoint` | Het procesgeheugen met CRIU vastleggen en herstellen |
| `--bwlimit <limit>` | Maximale overdrachtssnelheid, bijvoorbeeld `12.5M`, `12Mi` of `100Mbps` |
| `--skip-dns` | DNS-records niet wijzigen |
| `--keep-source` | De bronimages bewaren na een geslaagde verplaatsing |
| `--delta-base <guid>`, `--strategy <strategy>` | Geavanceerde sturing van de delta bij de omschakeling. Zie [deltaoverdracht](/nl/docs/repo-branching-delta) |

## Push of migrate

| | `repo push` | `repo migrate` |
|---|---|---|
| Bewerking | Kopiëren | Verplaatsen |
| De bron daarna | Ongewijzigd | Verwijderd, tenzij `--keep-source` |
| Downtime | Geen | Korte omschakeling |
| DNS-update | Nee | Ja, tenzij `--skip-dns` |
| Gebruikelijk gebruik | Back-up, stagingkloon | Vervanging van een machine |

## Resten opruimen

Na het verwijderen van repository's of het herstellen na mislukte bewerkingen kunnen er verweesde koppelmappen en vergrendelingsbestanden achterblijven. Bekijk eerst wat er wordt verwijderd en verwijder het dan:

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Alleen resources waarvoor geen bijbehorende repository-image bestaat, worden verwijderd, en koppelmappen die niet leeg zijn, worden nooit verwijderd. Zie [Opschonen](/nl/docs/pruning) voor alle opties.

## Gerelateerd

- [Repository's](/nl/docs/repositories)
- [Tutorial over live migratie](/nl/docs/tutorial-live-migration)
- [Migratiegids](/nl/docs/migration)
