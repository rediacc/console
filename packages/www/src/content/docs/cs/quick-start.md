---
title: "Rychlý start"
description: "Nainstalujte rdc, přidejte server a spusťte kontejnerovou službu v šifrovaném repozitáři."
category: Guides
tags:
  - getting-started
  - containers
subcategory: setup
order: -1
language: cs
sourceHash: "221846a8e7bff970"
---

# Rychlý start

Rediacc provozuje šifrovaná, izolovaná kontejnerová prostředí na serverech, které vlastní zákazník. Repozitář je jeden šifrovaný soubor na disku; po připojení se z něj stane složka s vlastním démonem Dockeru a daty aplikace. Tato stránka vás provede od čisté pracovní stanice po běžící službu a její fork.

Používají se dva nástroje. `rdc` je CLI na pracovní stanici. Agent Rediacc běží na serveru a instaluje ho `rdc machine setup`, takže na server se ručně nic neinstaluje.

## Instalace CLI

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
rdc doctor
```

`rdc doctor` zkontroluje potřebné nástroje a klíč SSH. Windows, správce balíčků a Docker popisuje stránka [Instalace](/cs/docs/installation), požadavky na server najdete na stránce [Požadavky](/cs/docs/requirements).

## Klíč SSH pro rdc

Server musí důvěřovat veřejnému klíči pracovní stanice.

```bash
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519
ssh-copy-id -i ~/.ssh/id_ed25519 user@your-server-ip
rdc config ssh set --key ~/.ssh/id_ed25519
```

## Přidání a nastavení serveru

Máte-li účet, spusťte před přidáním serveru `rdc auth login` a potom [`rdc vault enable`](/cs/docs/config-storage-sync). Portál účtu pak zobrazí servery a aplikace z tohoto počítače.

```bash
rdc machine add my-server --ip 192.168.1.100 --user admin
rdc machine setup my-server
```

Příkaz načte hostitelské klíče, nainstaluje agenta Rediacc a vytvoří šifrované datové úložiště. Možnosti popisuje stránka [Nastavení stroje](/cs/docs/setup).

## Vytvoření a spuštění repozitáře

1. Vytvořte repozitář o velikosti 2 GB. Připojí se a spustí se jeho démon Dockeru:

   ```bash
   rdc repo create my-app -m my-server --size 2G
   ```

2. Vypište šablony a jednu použijte. Než lze cokoli spustit, potřebuje repozitář `docker-compose.yml` a `Rediaccfile`:

   ```bash
   rdc repo admin template list
   rdc repo admin template apply my-app --template app-postgres
   ```

3. Spusťte služby a zkontrolujte stav:

   ```bash
   rdc repo up my-app
   rdc repo status my-app
   ```

`repo up` v případě potřeby repozitář připojí.

## Práce uvnitř repozitáře

```bash
rdc vscode connect my-app
rdc term connect my-app
rdc repo tunnel my-app -c app
```

VS Code i terminál se otevřou uvnitř sandboxu repozitáře, kde `docker ps` vypíše jen kontejnery tohoto repozitáře. Tunel přesměruje port kontejneru na `localhost`. Přenos souborů a další možnosti popisuje stránka [Nástroje](/cs/docs/tools).

## Fork repozitáře

```bash
rdc repo fork my-app --tag experiment --up
rdc repo list -m my-server
rdc repo delete my-app:experiment
```

Fork je izolovaná kopie, která s originálem sdílí nezměněná data, takže je připravený během sekund, ať je repozitář jakkoli velký. Je to bezpečné místo pro vyzkoušení migrace nebo aktualizace. Odstraněním forku se originál nijak nezmění.

## Záloha a přesun

```bash
rdc backup snapshot my-app
rdc repo push my-app --to backup-server
```

Snímky se ukládají do úložiště bloků a vyžadují server účtů a repozitář s licencí. `repo push` zkopíruje repozitář na jiný stroj. Plány, dobu uchovávání a obnovení popisuje stránka [Zálohování a obnova](/cs/docs/backup-restore).

## Související

- [Repozitáře](/cs/docs/repositories): změna velikosti, fork a povýšení
- [Služby](/cs/docs/services): soubor Rediaccfile
- [Síť](/cs/docs/networking): domény a TLS
- [Architektura](/cs/docs/architecture): model izolace
- [Průvodce migrací](/cs/docs/migration): přenesení existujícího projektu
- [Pravidla Rediacc](/cs/docs/rules-of-rediacc): před prvním nasazením do produkce
- [Řešení potíží](/cs/docs/troubleshooting)
