---
title: "Hurtig start"
description: "Installer rdc, tilføj en server, og kør en containeriseret tjeneste i et krypteret repository."
category: Guides
tags:
  - getting-started
  - containers
subcategory: setup
order: -1
language: da
sourceHash: "221846a8e7bff970"
---

# Hurtig start

Rediacc kører krypterede, isolerede containermiljøer på servere, som kunden selv ejer. Et repository er én krypteret fil på disken; når det monteres, bliver det til en mappe med sin egen Docker-daemon og sine egne appdata. Denne side går fra en ny arbejdsstation til en kørende tjeneste og en fork af den.

Du bruger to værktøjer. `rdc` er CLI'en på arbejdsstationen. Rediacc-agenten kører på serveren og installeres af `rdc machine setup`, så du installerer ikke selv noget på serveren.

## Installer CLI'en

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
rdc doctor
```

`rdc doctor` kontrollerer værktøjskæden og SSH-nøglen. Windows, pakkehåndteringer og Docker er beskrevet i [Installation](/da/docs/installation); serverkravene står i [Systemkrav](/da/docs/requirements).

## Giv rdc en SSH-nøgle

Serveren skal stole på arbejdsstationens offentlige nøgle.

```bash
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519
ssh-copy-id -i ~/.ssh/id_ed25519 user@your-server-ip
rdc config ssh set --key ~/.ssh/id_ed25519
```

## Tilføj og opsæt serveren

Har du en konto, så kør `rdc auth login` og derefter [`rdc vault enable`](/da/docs/config-storage-sync), før du tilføjer en server. Kontoportalen viser derefter denne computers servere og apps.

```bash
rdc machine add my-server --ip 192.168.1.100 --user admin
rdc machine setup my-server
```

Opsætningen scanner værtsnøglerne, installerer Rediacc-agenten og opretter den krypterede datastore. De enkelte valgmuligheder er beskrevet i [Opsætning af maskiner](/da/docs/setup).

## Opret og start et repository

1. Opret et repository på 2 GB. Det monteres, og dets Docker-daemon starter:

   ```bash
   rdc repo create my-app -m my-server --size 2G
   ```

2. Vis skabelonerne, og anvend en. Et repository skal have en `docker-compose.yml` og en `Rediaccfile`, før noget kan starte:

   ```bash
   rdc repo admin template list
   rdc repo admin template apply my-app --template app-postgres
   ```

3. Start tjenesterne, og kontrollér derefter tilstanden:

   ```bash
   rdc repo up my-app
   rdc repo status my-app
   ```

`repo up` monterer repositoryet, når det er nødvendigt.

## Arbejd inde i repositoryet

```bash
rdc vscode connect my-app
rdc term connect my-app
rdc repo tunnel my-app -c app
```

VS Code og terminalen åbner inde i repositoryets sandbox, hvor `docker ps` kun viser dette repositorys containere. Tunnellen videresender en containerport til `localhost`. Filoverførsel og flere muligheder er beskrevet i [Værktøjer](/da/docs/tools).

## Fork repositoryet

```bash
rdc repo fork my-app --tag experiment --up
rdc repo list -m my-server
rdc repo delete my-app:experiment
```

En fork er en isoleret kopi, der deler uændrede data med originalen, så den er klar på få sekunder, uanset hvor stort repositoryet er. Det er et sikkert sted at teste en migrering eller en opgradering. Sletter du forken, forbliver originalen urørt.

## Sikkerhedskopiér og flyt

```bash
rdc backup snapshot my-app
rdc repo push my-app --to backup-server
```

Snapshots går til chunklageret og kræver en kontoserver og et repository med licens. `repo push` kopierer et repository til en anden maskine. Se [Sikkerhedskopiering og gendannelse](/da/docs/backup-restore) for tidsplaner, opbevaring og gendannelser.

## Relateret

- [Repositories](/da/docs/repositories) om ændring af størrelse, forks og forfremmelse
- [Tjenester](/da/docs/services) om Rediaccfile
- [Netværk](/da/docs/networking) om domæner og TLS
- [Arkitektur](/da/docs/architecture) om isolationsmodellen
- [Migreringsvejledning](/da/docs/migration) om at flytte et eksisterende projekt over
- [Reglerne for Rediacc](/da/docs/rules-of-rediacc) før den første udrulning til produktion
- [Fejlfinding](/da/docs/troubleshooting)
