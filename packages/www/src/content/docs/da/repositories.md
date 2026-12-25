---
title: "Repositories"
description: "Opret, montér, vis, fork og slet krypterede repositories på fjernmaskiner."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4
language: da
sourceHash: "25834c9293c1dd8c"
---

# Repositories

Et repository er en krypteret, isoleret enhed på en fjernmaskine med sin egen nøgle, som opbevares i kundens konfiguration. Når det er monteret, giver det et isoleret filsystem til applikationens data, en dedikeret Docker-daemon adskilt fra værtens og et privat netværksområde med en egen adresse til hver tjeneste.

## Opret et repository

```bash
rdc repo create my-app -m server-1 --size 10G
```

`-m, --machine` og `--size` (for eksempel `5G` eller `50G`) er påkrævet. Kommandoen genererer værdierne for repositoryet, blandt andet:

- **Repositoryets GUID**: identificerer repositoryet på maskinen.
- **Disknøgle**: den adgangssætning, der åbner repositoryets disk og dets sikkerhedskopier. Den opbevares i kundens konfiguration, i feltet `credential`, og gemmes ikke på maskinen.

> **Opbevar disknøglen sikkert.** Går den tabt, kan dataene ikke gendannes.

## Montér og afmontér

Montering er en del af udrulningen: `rdc repo up` dekrypterer og monterer repositoryet og kører derefter dets Rediaccfile. Der er ingen særskilt kommando til montering.

```bash
rdc repo up my-app --no-start     # mount only, run no up() steps
rdc repo down my-app --unmount    # stop services, unmount, re-encrypt
```

`rdc repo down --checkpoint` gemmer den kørende tilstand for containere med labelen `rediacc.checkpoint=true` før afmontering. Se [Tjenester](/da/docs/services) om at starte og stoppe.

## Kontrollér status og vis liste

```bash
rdc repo status my-app
rdc repo list -m server-1
```

Listen har en kolonne `Type`:

| Type | Betydning |
|---|---|
| `grand` | Et repository på øverste niveau |
| `fork` | En fork af et andet repository |
| `unknown` | CLI'en kan ikke klassificere repositoryet, som regel en rest efter en afbrudt handling |

Ryd ukendte poster op med [`rdc machine prune --prune-unknown`](/da/docs/pruning#delete-unknown-images-with---prune-unknown).

## Fork

En fork er et nyt, selvstændigt repository med sin egen GUID og sit eget netværksområde. Den deler uændrede data med sit overordnede repository, så den er klar på få sekunder uanset størrelsen og optager kun ekstra diskplads, efterhånden som den ændres.

```bash
rdc repo fork my-app --tag staging         # creates my-app:staging
rdc repo fork my-app --tag staging --up    # fork, mount and start in one step
rdc repo fork my-app --tag scratch --up --no-wait
```

- En fork starter med det overordnede repositorys disknøgle og data, herunder adgangsoplysninger gemt i filer. Se [Det, Rediacc ikke isolerer](/da/docs/ai-agents-safety#what-rediacc-does-not-isolate).
- Hemmeligheder, GPU-tilladelser og privilegietilladelser kopieres ikke. En fork starter uden dem. Se [Hemmeligheder](/da/docs/repositories-secrets).
- `--no-wait` vender tilbage, så snart containerne er startet. Følg fremdriften med `rdc machine status <machine> --containers`.

Se [Git-lignende branching](/da/docs/repo-branching) om at fastfryse, navngive og flette forks som git-commits.

## Ret ejerskab

Filer, der uploades fra en arbejdsstation, beholder den lokale brugers ejerskab. Overdrag dem til den universelle bruger `rediacc`:

```bash
rdc repo admin ownership my-app
```

`--uid <uid>` angiver en anden ejer. `--root-owned` overdrager filer ejet af root til den ejer, med `--dry-run` til forhåndsvisning og `--undo` til at fortryde. [Migreringsvejledningen](/da/docs/migration) viser, hvornår det skal bruges.

## Validér og anvend en skabelon

```bash
rdc repo admin validate my-app
rdc repo admin template apply my-app --template my-template --file ./my-template.tar.gz
```

`validate` kontrollerer filsystemets integritet. `template list` viser de tilgængelige skabeloner.

## Slet

```bash
rdc repo delete my-app
```

Sletning ødelægger repositoryet og dets data og kan ikke fortrydes. En forks konfigurationspost arkiveres og kan gendannes med `rdc repo admin archive restore`. For et grand-repository arkiverer `--archive-config` også posten. Tilføj `--dry-run` for at forhåndsvise, eller `--purge-backups` for at få dets sikkerhedskopier i skyen slettet efter [ventetiden før sletning](/da/docs/backup-restore-retention#delayed-destruction), som standard 7 dage, i stedet for at lade dem udløbe.

## Relateret

- [Lagerplads og størrelse](/da/docs/repositories-storage): ændring af størrelse, trim og automatisk vækst
- [Ressourcegrænser](/da/docs/repositories-limits): hukommelse, CPU, I/O og RAM-volumen
- [Hemmeligheder](/da/docs/repositories-secrets): adgangsoplysninger ved udrulning
- [Migrer et repository](/da/docs/repositories-migrate): live-migrering og oprydning
- [Tjenester](/da/docs/services)
