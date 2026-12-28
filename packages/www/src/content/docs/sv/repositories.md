---
title: "Repositoryn"
description: "Skapa, montera, lista, forka och ta bort krypterade repositoryn på fjärrmaskiner."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4
language: sv
sourceHash: "94cbfa44c159155a"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Repositoryn

Ett repository är en krypterad, isolerad enhet på en fjärrmaskin, med en egen nyckel, som förvaras i kundens konfiguration. När det är monterat ger det ett isolerat filsystem för programdata, en egen Docker-daemon skild från värdens och ett privat nätverksintervall med en egen adress för varje tjänst.

## Skapa ett repository

```bash
rdc repo create my-app -m server-1 --size 10G
```

`-m, --machine` och `--size` (till exempel `5G` eller `50G`) krävs. Kommandot genererar repositoryts värden, bland annat:

- **GUID för repositoryt**: identifierar repositoryt på maskinen.
- **Disknyckel**: lösenfrasen som öppnar repositoryts disk och dess säkerhetskopior. Den förvaras i kundens konfiguration, i fältet `credential`, och lagras inte på maskinen.

> **Förvara disknyckeln säkert.** Går den förlorad kan data inte återskapas.

## Montera och avmontera

Montering ingår i driftsättningen: `rdc repo up` dekrypterar och monterar repositoryt och kör sedan dess Rediaccfile. Det finns inget separat kommando för montering.

```bash
rdc repo up my-app --no-start     # mount only, run no up() steps
rdc repo down my-app --unmount    # stop services, unmount, re-encrypt
```

`--checkpoint` accepteras inte i den här versionen. Appen startar från sin disk. Se [Tjänster](/sv/docs/services) om att starta och stoppa.

## Kontrollera status och lista

```bash
rdc repo status my-app
rdc repo list -m server-1
```

Listan har en kolumn `Type`:

| Typ | Betydelse |
|---|---|
| `grand` | Ett repository på högsta nivån, inte en fork |
| `fork` | En fork av ett annat repository |
| `unknown` | CLI:t kan inte klassificera repositoryt, vanligtvis en rest efter en avbruten åtgärd |

Rensa bort okända poster med [`rdc machine prune --prune-unknown`](/sv/docs/pruning#delete-unknown-images-with---prune-unknown).

## Forka

En fork är ett nytt, oberoende repository med ett eget GUID och ett eget nätverksintervall. Den delar oförändrade data med originalet, så den är klar på några sekunder oavsett storlek och tar extra diskutrymme först när den ändras.

```bash
rdc repo fork my-app --tag staging         # creates my-app:staging
rdc repo fork my-app --tag staging --up    # fork, mount and start in one step
rdc repo fork my-app --tag staging --to server-1 --up    # the same on another machine
rdc repo fork my-app --tag scratch --up --no-wait
```

- En fork börjar med originalets disknyckel och data, inklusive inloggningsuppgifter som lagrats i filer. Se [Det här isolerar Rediacc inte](/sv/docs/ai-agents-safety#what-rediacc-does-not-isolate).
- Hemligheter, GPU-tilldelningar och tilldelade privilegier kopieras inte. En fork börjar utan dem. Se [Hemligheter](/sv/docs/repositories-secrets).
- Med `--no-wait` avslutas kommandot när containrarna har startat. Följ förloppet med `rdc machine status <machine> --containers`.

Hur du fryser, namnger och slår ihop forkar som git-commits beskrivs i [Git-liknande förgrening](/sv/docs/repo-branching).

## Rätta till ägarskap

Filer som laddas upp från en arbetsstation behåller den lokala användarens ägarskap. Lämna över dem till den universella användaren `rediacc`:

```bash
rdc repo admin ownership my-app
```

`--uid <uid>` anger en annan ägare. `--root-owned` lämnar över filer som ägs av root till den ägaren, med `--dry-run` för förhandsgranskning och `--undo` för att ångra. [Migreringsguiden](/sv/docs/migration) visar när du ska använda det.

## Validera och tillämpa en mall

```bash
rdc repo admin validate my-app
rdc repo admin template apply my-app --template my-template --file ./my-template.json
```

`validate` kontrollerar filsystemets integritet. `template list` visar tillgängliga mallar.

## Ta bort

```bash
rdc repo delete my-app
```

En app stoppas, och dess maskin sparar disken i minst 7 dagar. Fram till dess kan du hämta tillbaka den med dess data, hemligheter och säkerhetskopior i molnet:

```bash
rdc repo deleted list
rdc repo undelete my-app
```

En fork tas bort direkt, och dess data kan inte hämtas tillbaka. En person kan också ta bort en app direkt, med `--now` vid en terminal. En AI-agent kan inte göra det.

Lägg till `--dry-run` för förhandsgranskning. Tillsammans med `--now` kan du lägga till `--purge-backups` för att få appens säkerhetskopior i molnet borttagna efter [fördröjningen för borttagningar](/sv/docs/backup-restore-retention#delayed-destruction), 7 dagar som standard, i stället för att låta dem gå ut.

## Relaterat

- [Lagring och storlek](/sv/docs/repositories-storage): ändra storlek, trimma och automatisk tillväxt
- [Resursgränser](/sv/docs/repositories-limits): minne, CPU, I/O och RAM-volym
- [Hemligheter](/sv/docs/repositories-secrets): inloggningsuppgifter vid driftsättning
- [Migrera ett repository](/sv/docs/repositories-migrate): hur en flytt går till, och rensning
- [Tjänster](/sv/docs/services)
