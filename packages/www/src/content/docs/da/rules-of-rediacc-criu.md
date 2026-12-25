---
title: "Regler for live-migrering"
description: "Mærk containere til checkpoint og gendannelse, og skriv applikationer, der overlever en gendannelse."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: da
sourceHash: "2ad4f41271fe5115"
---

# Regler for live-migrering

Checkpoint og gendannelse (CRIU) gemmer hukommelsestilstanden i kørende containere, så de fortsætter, hvor de slap, på den samme maskine eller på en anden. Det skal slås til pr. container, og applikationerne skal kunne tåle de nulstillede forbindelser, som en gendannelse medfører.

## Slå det til med en label

Tilføj `rediacc.checkpoint=true` til hver container, hvis procestilstand skal bevares. Containere uden labelen, for eksempel databaser og cacher, starter forfra og gendanner sig med deres egne mekanismer (en write-ahead-log eller en append-only-fil). CRIU installeres af `rdc machine setup`.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

Angiv ikke CRIU-capabilities manuelt. `renet compose` tilføjer det minimum, en mærket container har brug for: et lille sæt ekstra capabilities, ingen AppArmor-begrænsning og værtens user namespace. Containere uden labelen beholder den strengere standardopsætning. Dockers standardprofil for seccomp bevares.

## Forløb med checkpoint

| Kommando | Virkning |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Gemmer procestilstanden før stop. Næste `repo up` gendanner den. Det er det primære forløb på samme maskine. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Gemmer hukommelses- og disktilstanden for mærkede containere og overfører volumenet. Gendan på målet. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Kloner den kørende forælders tilstand til en fork. Forkens `repo up` gendanner den, mens forælderen bliver ved med at køre. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Flytter et repository med dets procestilstand. |
| `rdc repo up <repo> --skip-checkpoint` | Ignorerer den gemte tilstand og starter forfra. |

`repo up` gendanner automatisk checkpointdata, når de findes. Gendannelsen følger `depends_on` i compose: databaser startes først og skal bestå sundhedstjekket, derefter gendannes de mærkede applikationscontainere.

Gendannede processer, der holder fast i forælderens adresser, når i stedet forkens egne tjenester, så de bruger forkens data og aldrig forælderens.

## Skriv applikationer, der overlever en gendannelse

- **TCP-forbindelser er forældede efter en gendannelse.** Intet understøttet forløb bevarer etablerede forbindelser, så hver vedvarende forbindelse (databasepuljer, websockets, køer) skal håndtere `ECONNRESET` og oprette forbindelsen igen.
- Brug biblioteker til forbindelsespuljer, der selv genopretter forbindelsen.
- Tilføj et sikkerhedsnet mod fejl fra forældede sockets, der opstår inde i bibliotekerne, for eksempel en `uncaughtException`-handler i Node.js.
- Lad genstartspolitikkerne være. De styres automatisk.
- Opret forbindelse til andre tjenester via tjenestens navn, ikke via Dockers DNS-navne.

[Heartbeat-skabelonen](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat) er en referenceimplementering.

## Relateret

- [Reglerne for Rediacc](/da/docs/rules-of-rediacc)
- [Sikkerhedskopiering og gendannelse](/da/docs/backup-restore)
- [Repositories](/da/docs/repositories)
- [Tutorial om live-migrering](/da/docs/tutorial-live-migration)
