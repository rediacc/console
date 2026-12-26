---
title: "Referenční příručka serveru: příkazy"
description: "Příkazy rdc pro repozitáře, compose, démony, proxy, stav, checkpointy a údržbu na serveru a několik příkazů spouštěných přímo na serveru."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3.1
language: cs
sourceHash: "7cddf6671a5237c9"
---

# Referenční příručka serveru: příkazy

Pro každou úlohu na serveru existuje příkaz `rdc`, který se spouští z pracovní stanice, postará se o přihlašovací údaje a určí stroj. Několik příkazů se spouští přímo na serveru, uvnitř Rediaccfile nebo v rootovském shellu otevřeném pomocí `rdc term connect`. Všechny přepínače zobrazíte spuštěním libovolného příkazu s `--help`. Pracovní postupy popisuje [Referenční příručka serveru](/cs/docs/server-reference).

## Repozitáře

| Úloha | Příkaz |
|---|---|
| Seznam | `rdc repo list -m server-1` |
| Podrobnosti | `rdc repo status my-app` |
| Vytvoření | `rdc repo create my-app -m server-1 --size 2G` |
| Spuštění (připojení a `up()`) | `rdc repo up my-app` |
| Zastavení (`down()`) | `rdc repo down my-app` |
| Fork (hotový během sekund při jakékoli velikosti) | `rdc repo fork my-app --tag {tag}` |
| Zvětšení za běhu | `rdc repo expand my-app --size 4G` |
| Odstranění se všemi daty | `rdc repo delete my-app` |

## Compose a Docker

Uvnitř Rediaccfile spouštějí a zastavují funkce `up()` a `down()` služby pomocí `renet compose`, příkazu agenta Rediacc na serveru:

```bash
renet compose -- up -d
renet compose -- down
```

Z pracovní stanice čtěte logy a spouštějte příkazy v kontejneru pomocí `rdc`:

```bash
rdc repo logs my-app -c {container}
rdc repo exec my-app -c {container} -- ps aux
```

Compose spouštějte z adresáře, který obsahuje `docker-compose.yml`.

## Stav

```bash
rdc machine status server-1        # system, repositories, containers and services
rdc repo list -m server-1          # repositories with status and disk usage
rdc repo status my-app             # one repository: mount, daemon, containers, disk
```

## Démoni

Každý repozitář má vlastního démona Dockeru, který se spouští a zastavuje spolu s ním:

```bash
rdc repo status my-app             # is the daemon running
rdc repo health my-app             # run the repository's health checks
rdc repo repair my-app             # run its repair steps, then check again
```

## Proxy

```bash
rdc machine infra show server-1    # proxy, DNS and certificate configuration
rdc machine infra push server-1    # apply it to the machine
```

Na serveru hlásí `sudo renet proxy status`, `sudo renet proxy routes` a `sudo renet proxy health` stav proxy, její trasy a jejich kondici. Trasy se odvozují ze štítků kontejnerů. Viz [Síť](/cs/docs/networking).

## Checkpointy

Checkpoint uloží stav běžících kontejnerů, takže fork nebo obnovení může pokračovat tam, kde byly. Zachytíte ho při vytváření forku:

```bash
rdc repo fork my-app --tag {tag} --checkpoint
```

Fork obnoví uložené procesy při prvním `rdc repo up`. Obraz paměti se obnoví jen tehdy, když na disku od jeho pořízení nic neběželo. Jinak se aplikace spustí ze svého disku a rdc to oznámí. Viz [Pravidla živé migrace](/cs/docs/rules-of-rediacc-criu).

## Zálohy

Používejte `rdc backup snapshot` a `rdc repo push` nebo `rdc repo pull`. Postarají se o přihlašovací údaje i o určení stroje. Viz [Zálohování a obnova](/cs/docs/backup-restore).

## Údržba

```bash
rdc machine prune server-1 --dry-run   # preview leftover resources
rdc machine prune server-1             # remove them
rdc datastore list server-1            # datastores on the machine
rdc datastore status <datastore>       # one datastore: usage, repositories, snapshots
rdc repo trim -m server-1              # return freed space to the datastore
rdc machine repair server-1            # run the safe fixes for health findings
```

## Sandbox souborového systému

Relace shellu otevřené do repozitáře pomocí `rdc term connect my-app` nebo `rdc vscode connect my-app` jsou omezené na soubory daného repozitáře. Omezení uplatňuje server a není potřeba nic nastavovat.

## Hub

`renet hub` instaluje a spravuje na serveru prostředí pro jednotlivé uživatele. Viz [Hub](/cs/docs/hub).

## Související

- [Referenční příručka serveru](/cs/docs/server-reference)
- [Referenční příručka serveru: úložiště](/cs/docs/server-reference-storage)
- [CLI a serverový agent](/cs/docs/cli-and-server-agent)
