---
title: "Rýchly štart"
description: "Nainštalujte rdc, pridajte server a spustite kontajnerovú službu v šifrovanom repozitári."
category: Guides
tags:
  - getting-started
  - containers
subcategory: setup
order: -1
language: sk
sourceHash: "221846a8e7bff970"
---

# Rýchly štart

Rediacc spúšťa šifrované, izolované kontajnerové prostredia na serveroch, ktoré patria zákazníkovi. Repozitár je jeden šifrovaný súbor na disku. Po pripojení sa z neho stane priečinok s vlastným démonom Docker a údajmi aplikácie. Táto stránka vás prevedie od čistej pracovnej stanice po bežiacu službu a jej fork.

Používajú sa dva nástroje. `rdc` je CLI na pracovnej stanici. Agent Rediacc beží na serveri a inštaluje ho `rdc machine setup`, takže na serveri sa nič neinštaluje ručne.

## Inštalácia CLI

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
rdc doctor
```

`rdc doctor` skontroluje nástroje a kľúč SSH. Windows, správcov balíčkov a Docker opisuje [Inštalácia](/sk/docs/installation). Čo potrebuje server, uvádza stránka [Požiadavky](/sk/docs/requirements).

## Kľúč SSH pre rdc

Server musí dôverovať verejnému kľúču pracovnej stanice.

```bash
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519
ssh-copy-id -i ~/.ssh/id_ed25519 user@your-server-ip
rdc config ssh set --key ~/.ssh/id_ed25519
```

## Pridanie a nastavenie servera

Ak máte účet, pred pridaním servera spustite `rdc auth login` a potom [`rdc vault enable`](/sk/docs/config-storage-sync). Portál účtu potom zobrazí servery a aplikácie z tohto počítača.

```bash
rdc machine add my-server --ip 192.168.1.100 --user admin
rdc machine setup my-server
```

Nastavenie naskenuje hostiteľské kľúče, nainštaluje agenta Rediacc a vytvorí šifrované dátové úložisko. Možnosti opisuje [Nastavenie stroja](/sk/docs/setup).

## Vytvorenie a spustenie repozitára

1. Vytvorte repozitár s veľkosťou 2 GB. Pripojí sa a spustí sa jeho démon Docker:

   ```bash
   rdc repo create my-app -m my-server --size 2G
   ```

2. Vypíšte šablóny a jednu použite. Skôr než sa niečo spustí, repozitár potrebuje `docker-compose.yml` a `Rediaccfile`:

   ```bash
   rdc repo admin template list
   rdc repo admin template apply my-app --template app-postgres
   ```

3. Spustite služby a potom skontrolujte stav:

   ```bash
   rdc repo up my-app
   rdc repo status my-app
   ```

`repo up` v prípade potreby repozitár pripojí.

## Práca v repozitári

```bash
rdc vscode connect my-app
rdc term connect my-app
rdc repo tunnel my-app -c app
```

VS Code aj terminál sa otvoria v sandboxe repozitára, kde `docker ps` vypíše iba kontajnery tohto repozitára. Tunel presmeruje port kontajnera na `localhost`. Prenos súborov a ďalšie možnosti opisuje stránka [Nástroje](/sk/docs/tools).

## Fork repozitára

```bash
rdc repo fork my-app --tag experiment --up
rdc repo list -m my-server
rdc repo delete my-app:experiment
```

Fork je izolovaná kópia, ktorá zdieľa nezmenené údaje s originálom, takže je pripravený za pár sekúnd, nech je repozitár akokoľvek veľký. Je to bezpečné miesto na otestovanie migrácie alebo aktualizácie. Odstránením forku originál zostane nedotknutý.

## Zálohovanie a presun

```bash
rdc backup snapshot my-app
rdc repo push my-app --to backup-server
```

Snímky sa ukladajú do úložiska blokov a potrebujú server účtov a licencovaný repozitár. `repo push` skopíruje repozitár na iný stroj. Plánovanie, uchovávanie a obnovenie záloh opisuje [Zálohovanie a obnovenie](/sk/docs/backup-restore).

## Súvisiace

- [Repozitáre](/sk/docs/repositories): zmena veľkosti, fork a promote
- [Služby](/sk/docs/services): Rediaccfile
- [Sieť](/sk/docs/networking): domény a TLS
- [Architektúra](/sk/docs/architecture): model izolácie
- [Návod na migráciu](/sk/docs/migration): prenos existujúceho projektu
- [Pravidlá Rediacc](/sk/docs/rules-of-rediacc): pred prvým produkčným nasadením
- [Riešenie problémov](/sk/docs/troubleshooting)
