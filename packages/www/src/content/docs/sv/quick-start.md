---
title: Snabbstart
description: Installera rdc, lägg till en server och kör en containertjänst i ett krypterat repository.
category: Guides
tags:
  - getting-started
  - containers
subcategory: setup
order: -1
language: sv
sourceHash: "221846a8e7bff970"
---

# Snabbstart

Rediacc kör krypterade, isolerade containermiljöer på servrar som kunden äger. Ett repository är en krypterad fil på disken. När det monteras blir det en mapp med egen Docker-daemon och egna appdata. Den här sidan tar dig från en ny arbetsstation till en körande tjänst och en fork av den.

Två verktyg används. `rdc` är CLI:t på arbetsstationen. Rediacc-agenten körs på servern och installeras av `rdc machine setup`, så du installerar inget på servern för hand.

## Installera CLI:t

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
rdc doctor
```

`rdc doctor` kontrollerar verktygskedjan och SSH-nyckeln. Windows, pakethanterare och Docker beskrivs i [Installation](/sv/docs/installation). Krav på servern finns i [Systemkrav](/sv/docs/requirements).

## Ge rdc en SSH-nyckel

Servern måste lita på arbetsstationens publika nyckel.

```bash
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519
ssh-copy-id -i ~/.ssh/id_ed25519 user@your-server-ip
rdc config ssh set --key ~/.ssh/id_ed25519
```

## Lägg till och förbered servern

Om du har ett konto, kör `rdc auth login` och sedan [`rdc vault enable`](/sv/docs/config-storage-sync) innan du lägger till en server. Kontoportalen visar sedan servrarna och apparna från den här datorn.

```bash
rdc machine add my-server --ip 192.168.1.100 --user admin
rdc machine setup my-server
```

Förberedelsen läser av värdnycklarna, installerar Rediacc-agenten och skapar det krypterade datalagret. Alternativen finns i [Konfigurera en maskin](/sv/docs/setup).

## Skapa och starta ett repository

1. Skapa ett repository på 2 GB. Det monteras och dess Docker-daemon startar:

   ```bash
   rdc repo create my-app -m my-server --size 2G
   ```

2. Lista mallarna och använd en. Ett repository behöver en `docker-compose.yml` och en `Rediaccfile` innan något kan starta:

   ```bash
   rdc repo admin template list
   rdc repo admin template apply my-app --template app-postgres
   ```

3. Starta tjänsterna och kontrollera sedan tillståndet:

   ```bash
   rdc repo up my-app
   rdc repo status my-app
   ```

`repo up` monterar repositoryt vid behov.

## Arbeta i repositoryt

```bash
rdc vscode connect my-app
rdc term connect my-app
rdc repo tunnel my-app -c app
```

VS Code och terminalen öppnas i repositoryts sandlåda, där `docker ps` bara listar containrarna i det här repositoryt. Tunneln vidarebefordrar en containerport till `localhost`. Filöverföring och fler alternativ finns i [Verktyg](/sv/docs/tools).

## Forka repositoryt

```bash
rdc repo fork my-app --tag experiment --up
rdc repo list -m my-server
rdc repo delete my-app:experiment
```

En fork är en isolerad kopia som delar oförändrade data med originalet, så den är klar på några sekunder hur stort repositoryt än är. Den är en säker plats att testa en migrering eller uppgradering. Originalet förblir orört när du tar bort forken.

## Säkerhetskopiera och flytta

```bash
rdc backup snapshot my-app
rdc repo push my-app --to backup-server
```

Ögonblicksbilder går till lagret för datablock och kräver en kontoserver och ett licensierat repository. `repo push` kopierar ett repository till en annan maskin. Se [Säkerhetskopiering och återställning](/sv/docs/backup-restore) för scheman, lagringstid och återställningar.

## Relaterat

- [Repositoryn](/sv/docs/repositories) för storleksändring, forkning och befordran
- [Tjänster](/sv/docs/services) för Rediaccfile
- [Nätverk](/sv/docs/networking) för domäner och TLS
- [Arkitektur](/sv/docs/architecture) för isoleringsmodellen
- [Migreringsguide](/sv/docs/migration) för att ta med ett befintligt projekt
- [Rediaccs regler](/sv/docs/rules-of-rediacc) före den första driftsättningen i produktion
- [Felsökning](/sv/docs/troubleshooting)
