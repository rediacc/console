---
title: "Regler for live-migrering"
description: "Hvad rdc gør med --checkpoint og --skip-checkpoint i denne version, og hvad flaget krævede indtil nu."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: da
sourceHash: "9bf150bef905c00f"
---

# Regler for live-migrering

> `--checkpoint` accepteres ikke i denne version. Appen starter fra sin disk. Denne side beskriver, hvad der kan vende tilbage i en senere version.

| Kommando | Virkning |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Afvises i denne version. Appen starter fra sin disk. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Afvises i denne version. Appen starter fra sin disk. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Afvises i denne version. Appen starter fra sin disk. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Afvises i denne version. Appen starter fra sin disk. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | Afvises i denne version. Appen starter fra sin disk. |
| `rdc repo up <repo> --skip-checkpoint` | Ingen virkning i denne version: appen starter altid fra sin disk. |

## I en senere version

Flaget kan vende tilbage i en senere version. Indtil nu har det krævet følgende.

Checkpoint og gendannelse (CRIU) gemmer hukommelsestilstanden i kørende containere, så de fortsætter, hvor de slap, på den samme maskine eller på en anden. Det skal slås til pr. container, og applikationerne skal kunne tåle de nulstillede forbindelser, som en gendannelse medfører.

### Slå det til med en label

Tilføj `rediacc.checkpoint=true` til hver container, hvis procestilstand skal bevares. Containere uden labelen, for eksempel databaser og cacher, starter forfra og gendanner sig med deres egne mekanismer (en write-ahead-log eller en append-only-fil). CRIU installeres af `rdc machine setup`.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

Angiv ikke CRIU-capabilities manuelt. `renet compose` tilføjer det minimum, en mærket container har brug for: et lille sæt ekstra capabilities, ingen AppArmor-begrænsning og værtens user namespace. Containere uden labelen beholder den strengere standardopsætning. Dockers standardprofil for seccomp bevares.

### Forløb med checkpoint

`repo up` gendanner automatisk checkpointdata, når de findes. Hukommelsesbilledet gendannes kun, når intet har kørt på disken, siden det blev taget. Ellers starter appen fra sin disk, og rdc giver besked. Gendannelsen følger `depends_on` i compose: databaser startes først og skal bestå sundhedstjekket, derefter gendannes de mærkede applikationscontainere.

Gendannede processer, der holder fast i forælderens adresser, når i stedet forkens egne tjenester, så de bruger forkens data og aldrig forælderens.

### Skriv applikationer, der overlever en gendannelse

- **TCP-forbindelser er forældede efter en gendannelse.** Intet understøttet forløb bevarer etablerede forbindelser, så hver vedvarende forbindelse (databasepuljer, websockets, køer) skal håndtere `ECONNRESET` og oprette forbindelsen igen.
- Brug biblioteker til forbindelsespuljer, der selv genopretter forbindelsen.
- Tilføj et sikkerhedsnet mod fejl fra forældede sockets, der opstår inde i bibliotekerne, for eksempel en `uncaughtException`-handler i Node.js.
- Lad genstartspolitikkerne være. De styres automatisk.
- Opret forbindelse til andre tjenester via tjenestens navn, ikke via Dockers DNS-navne.

[Heartbeat-skabelonen](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat) er en referenceimplementering.

### Grænser for checkpoint og gendannelse

Checkpoints har disse begrænsninger:

- **Kerne.** Linux 6.1 eller nyere på begge maskiner.
- **Værtsnetværk.** Containere med brugerdefinerede netværkskonfigurationer kan ikke få et checkpoint.
- **Hukommelse.** Checkpointet er lige så stort som processens residente hukommelse. En proces, der cacher 4 GB, giver et checkpoint på 4 GB.
- **Live-fork på samme maskine.** `rdc repo fork <name> --tag <tag> --checkpoint` efterfulgt af `rdc repo up` virker, mens det overordnede repository kører. Gendannede processer omdirigeres fra det overordnede repositorys adresser til forkens egne, og første genbrug af en gendannet TCP-forbindelse fejler stadig.

## Relateret

- [Reglerne for Rediacc](/da/docs/rules-of-rediacc)
- [Sikkerhedskopiering og gendannelse](/da/docs/backup-restore)
- [Repositories](/da/docs/repositories)
- [Tutorial om live-migrering](/da/docs/tutorial-live-migration)
