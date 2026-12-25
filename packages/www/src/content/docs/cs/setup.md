---
title: "Nastavení stroje"
description: "Vytvořte konfiguraci, zaregistrujte server a zřiďte ho pro šifrované repozitáře."
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3
language: cs
sourceHash: "af09c2e52c2868a8"
---

# Nastavení stroje

Stroj je server, na kterém běží repozitáře. Jeho nastavení tvoří tři příkazy: vytvořit konfiguraci, zaregistrovat server a připravit ho. Veřejný provoz, backendy úložiště a zřizování v cloudu jsou volitelné a mají vlastní stránky.

## Vytvoření konfigurace

Konfigurace je pojmenovaný soubor s nastavením SSH, stroji a mapováním repozitářů. Ukládá se do `~/.config/rediacc/<name>.json`; výchozí konfigurace je `rediacc.json` a vytvoří se automaticky při prvním použití.

```bash
rdc config init my-infra --ssh-key ~/.ssh/id_ed25519
```

Klíč můžete později změnit příkazem `rdc config ssh set --key <path>`.

## Přidání stroje

```bash
rdc machine add server-1 --ip 203.0.113.50 --user deploy
```

| Volba | Popis |
|--------|-------------|
| `--ip <address>` | IP adresa nebo název hostitele serveru |
| `--user <username>` | Uživatel SSH, který potřebuje práva `sudo` |
| `--port <port>` | Port SSH, výchozí je `22` |

Příkaz načte hostitelské klíče SSH serveru. Po přeinstalaci serveru je obnovte pomocí `rdc machine scan-keys server-1`. Zaregistrované stroje vypíšete pomocí `rdc machine list`.

## Příprava stroje

```bash
rdc machine setup server-1
```

Příkaz nainstaluje odpovídajícího agenta Rediacc, Docker, containerd a nástroje pro šifrování disku, vytvoří systémového uživatele `rediacc` a připraví datové úložiště pro šifrované repozitáře. Můžete ho bezpečně spustit znovu.

| Volba | Popis |
|--------|-------------|
| `--datastore-path <path>` | Adresář datového úložiště na serveru, výchozí je `/mnt/rediacc` |
| `--datastore-size <size>` | Podíl disku k přidělení, výchozí je `95%`; přijímá `50G` nebo `1T` |
| `--offline` | Nastavení v izolovaném prostředí: žádná volání správce balíčků, takže Docker a jeho nástroje už musí být nainstalované |
| `--no-converge` | Nerestartuje démony repozitářů, kteří běží se starším uspořádáním běhového prostředí |
| `--debug` | Podrobný výstup |

Backendy datového úložiště a změnu velikosti popisuje stránka [Datová úložiště](/cs/docs/setup-datastore).

## Ověření spojení

```bash
rdc term connect server-1 -c "hostname"
rdc doctor
```

První příkaz spustí jeden příkaz přes SSH. `rdc doctor` zkontroluje místní nástroje, klíč SSH a konfiguraci. Chyby vysvětluje stránka [Řešení potíží](/cs/docs/troubleshooting).

## Konfigurace infrastruktury

Stroj, který obsluhuje veřejný provoz, potřebuje základní doménu, veřejné adresy a kontakt pro TLS. Nastavíte je pomocí `rdc machine infra set` a odešlete pomocí `rdc machine infra push`. Volby a chování DNS popisuje stránka [Nastavení veřejného provozu](/cs/docs/setup-infrastructure).

## Více konfigurací

Pro každé prostředí mějte samostatnou konfiguraci a u kteréhokoli příkazu ji vyberte pomocí `--config`:

```bash
rdc config init production --ssh-key ~/.ssh/id_prod
rdc config init staging --ssh-key ~/.ssh/id_staging
rdc repo list -m server-1 --config production
rdc config list
rdc config show
```

`rdc config current` vypíše aktivní konfiguraci. Proměnná prostředí `REDIACC_CONFIG` ji vybere pro celý shell.

## Související

- [Datová úložiště](/cs/docs/setup-datastore): místní úložiště a Ceph
- [Nastavení veřejného provozu](/cs/docs/setup-infrastructure): domény, TLS a DNS
- [Zřizování serverů v cloudu](/cs/docs/setup-cloud-provisioning): vytváření serverů u poskytovatele
- [Požadavky](/cs/docs/requirements): podporované serverové operační systémy
- [Repozitáře](/cs/docs/repositories): další krok
