---
title: "CLI a serverový agent"
description: "Co běží na pracovní stanici, co běží na serveru a proč na běžnou práci stačí rdc."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: architecture
order: 1
language: cs
sourceHash: "fc35718b4066450d"
---

# CLI a serverový agent

Rediacc se skládá ze dvou částí. CLI `rdc` běží na pracovní stanici a agent Rediacc běží na každém serveru. Ručně se instaluje jen `rdc`. Každý úkol se spouští z `rdc`.

| | rdc | Agent Rediacc |
|---|-----|-------|
| **Běží na** | Pracovní stanici | Každém serveru |
| **Připojení** | SSH | Přijímá práci od `rdc` |
| **Kdo ho používá** | Všichni | Řídí ho `rdc`, ručně se neobsluhuje nic |
| **Instalace** | Ručně | Instaluje a aktualizuje ho `rdc` |

> Každodenní práce probíhá celá v `rdc`.

## Jak spolupracují

Každý příkaz `rdc` zařídí celou práci z pracovní stanice:

1. Přečte místní konfiguraci (`~/.config/rediacc/rediacc.json`)
2. Připojí se k serveru přes SSH
3. Pokud je potřeba novější verze, aktualizuje agenta Rediacc na serveru
4. Spustí operaci na serveru
5. Vrátí výsledek do terminálu

Součástí postupu není ruční relace SSH ani instalace na straně serveru.

## Na běžnou práci používejte `rdc`

Všechny běžné úkoly procházejí přes `rdc` na pracovní stanici:

```bash
# Set up a new server
rdc machine setup server-1

# Create and start a repository
rdc repo create my-app -m server-1 --size 10G
rdc repo up my-app

# Stop a repository
rdc repo down my-app

# Check machine health
rdc machine health server-1
```

Celý postup krok za krokem najdete v [Rychlém startu](/cs/docs/quick-start).

Interaktivní shell na serveru otevřete příkazem `rdc term connect server-1`. Malá sada příkazů pro práci přímo na serveru, například nouzová obnova, když se pracovní stanice nemůže připojit, je uvedena na stránce [Referenční příručka serveru](/cs/docs/server-reference). Vyžadují oprávnění root (`sudo`).

## Experimentální: `rdc ops` (místní virtuální stroje)

`rdc ops` spravuje místní cluster virtuálních strojů na pracovní stanici:

```bash
rdc ops setup              # Install prerequisites (KVM or QEMU)
rdc ops up --basic         # Start a minimal cluster
rdc ops status             # Check VM status
rdc ops ssh --vm-id 1  # SSH into bridge VM
rdc ops ssh --vm-id 1 -c hostname  # Run a command on bridge VM
rdc ops down               # Destroy cluster
```

> Běží přes místní adaptér.

Tyto příkazy běží místně, ne přes SSH. Úplnou dokumentaci najdete v části [Experimentální virtuální stroje](/cs/docs/experimental-vms).

## Poznámka k souboru Rediaccfile

Soubor `Rediaccfile` spouští a zastavuje své služby pomocí `renet compose -- ...`, příkazu agenta Rediacc. Funkce v Rediaccfile běží na serveru, kde je agent už nainstalovaný, takže stejný soubor funguje na každém stroji.

Z pracovní stanice spouštějte a zastavujte úlohy pomocí `rdc repo up` a `rdc repo down`.
