---
title: "CLI a serverový agent"
description: "Čo beží na pracovnej stanici, čo na serveri a prečo na bežnú prácu stačí rdc."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: architecture
order: 1
language: sk
sourceHash: "fc35718b4066450d"
---

# CLI a serverový agent

Rediacc má dve časti. CLI `rdc` beží na pracovnej stanici a agent Rediacc beží na každom serveri. Ručne sa inštaluje iba `rdc`. Každá úloha sa spúšťa z `rdc`.

| | rdc | Agent Rediacc |
|---|-----|-------|
| **Beží na** | Pracovnej stanici | Každom serveri |
| **Pripája sa cez** | SSH | Prijíma prácu od `rdc` |
| **Používa** | Každý | Riadi ho `rdc`, ručne sa neobsluhuje |
| **Inštalácia** | Inštaluje sa ručne | Inštaluje a aktualizuje ho `rdc` |

> Každodenná práca prebieha celá v `rdc`.

## Ako spolupracujú

Každý príkaz `rdc` urobí celú prácu z pracovnej stanice:

1. Prečíta lokálnu konfiguráciu (`~/.config/rediacc/rediacc.json`)
2. Pripojí sa k serveru cez SSH
3. Ak treba novšiu verziu, aktualizuje agenta Rediacc na serveri
4. Vykoná operáciu na serveri
5. Vráti výsledok do terminálu

Netreba otvárať reláciu SSH ani nič ručne inštalovať na serveri.

## Na bežnú prácu používajte `rdc`

Všetky bežné úlohy vykonáte cez `rdc` na pracovnej stanici:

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

Celý postup krok za krokom nájdete v [Rýchlom štarte](/sk/docs/quick-start).

Interaktívny shell na serveri otvoríte príkazom `rdc term connect server-1`. Malá sada príkazov na prácu priamo na serveri, napríklad na núdzovú obnovu, keď sa pracovná stanica nevie pripojiť, je uvedená v [Referencii servera](/sk/docs/server-reference). Potrebujú oprávnenia root (`sudo`).

## Experimentálne: `rdc ops` (lokálne VM)

`rdc ops` spravuje lokálny klaster virtuálnych strojov na pracovnej stanici:

```bash
rdc ops setup              # Install prerequisites (KVM or QEMU)
rdc ops up --basic         # Start a minimal cluster
rdc ops status             # Check VM status
rdc ops ssh --vm-id 1  # SSH into bridge VM
rdc ops ssh --vm-id 1 -c hostname  # Run a command on bridge VM
rdc ops down               # Destroy cluster
```

> Beží cez lokálny adaptér.

Tieto príkazy sa spúšťajú lokálne, nie cez SSH. Úplnú dokumentáciu nájdete na stránke [Experimentálne VM](/sk/docs/experimental-vms).

## Poznámka k Rediaccfile

`Rediaccfile` spúšťa a zastavuje svoje služby pomocou `renet compose -- ...`, čo je príkaz agenta Rediacc. Funkcie z Rediaccfile bežia na serveri, kde je agent Rediacc už nainštalovaný, takže ten istý súbor funguje na každom stroji.

Z pracovnej stanice spúšťajte a zastavujte záťaže príkazmi `rdc repo up` a `rdc repo down`.
