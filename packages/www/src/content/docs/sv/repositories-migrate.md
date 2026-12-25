---
title: "Migrera ett repository"
description: "Livemigrera ett repository till en annan maskin med minimalt driftstopp och städa bort rester efter misslyckade åtgärder."
category: "Guides"
tags:
  - repositories
  - operations
subcategory: workloads
order: 4.4
language: sv
sourceHash: "b5faaa7a5979dccf"
---

# Migrera ett repository

`rdc repo migrate` flyttar ett repository från en maskin till en annan medan det körs. Driftstoppet begränsas till den sista synkroniseringen, vanligtvis några sekunder till några minuter beroende på hur snabbt data skrivs.

```bash
rdc repo migrate my-app@server-1 --to server-2
```

## Så går en migrering till

1. **Förkopiering.** Data överförs medan repositoryt fortsätter att köras på källan.
2. **Omkoppling.** Repositoryt stoppas på källan, en sista omgång synkroniserar de återstående ändringarna och repositoryt startas på målet.
3. **Växling.** Trafiken pekas om till den nya maskinen och DNS uppdateras, om du inte anger `--skip-dns`.

Som standard tas källavbildningarna bort när flytten har lyckats. Ange `--keep-source` för att behålla dem.

![Repository Live Migration](/img/repo-migrate-flow.svg)

## Alternativ

| Alternativ | Beskrivning |
|---|---|
| `--to <place>` | Maskin eller kluster som är mål |
| `--provision <provider>` | Provisionera först målet hos en molnleverantör, till exempel `hetzner` eller `linode` |
| `--checkpoint` | Spara och återställ processminnet med CRIU |
| `--bwlimit <limit>` | Tak för överföringshastigheten, till exempel `12.5M`, `12Mi` eller `100Mbps` |
| `--skip-dns` | Lämna DNS-posterna oförändrade |
| `--keep-source` | Behåll källavbildningarna efter en lyckad flytt |
| `--delta-base <guid>`, `--strategy <strategy>` | Avancerad styrning av deltat vid omkopplingen. Se [deltaöverföring](/sv/docs/repo-branching-delta) |

## Push eller migrering

| | `repo push` | `repo migrate` |
|---|---|---|
| Åtgärd | Kopiering | Flytt |
| Källan efteråt | Oförändrad | Borttagen om du inte anger `--keep-source` |
| Driftstopp | Inget | Kort omkoppling |
| DNS-uppdatering | Nej | Ja, om du inte anger `--skip-dns` |
| Vanlig användning | Säkerhetskopia, klon för testmiljö | Byte av maskin |

## Städa bort rester

När repositoryn har tagits bort eller åtgärder har misslyckats kan övergivna monteringskataloger och låsfiler finnas kvar. Förhandsgranska och ta sedan bort dem:

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Bara resurser utan motsvarande repositoryavbildning tas bort, och monteringskataloger som inte är tomma tas aldrig bort. Se [Rensning](/sv/docs/pruning) för alla alternativ.

## Relaterat

- [Repositoryn](/sv/docs/repositories)
- [Handledning om livemigrering](/sv/docs/tutorial-live-migration)
- [Migreringsguide](/sv/docs/migration)
