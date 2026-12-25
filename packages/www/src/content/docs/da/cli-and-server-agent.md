---
title: "CLI'en og serveragenten"
description: "Hvad der kører på arbejdsstationen, hvad der kører på serveren, og hvorfor det daglige arbejde kun kræver rdc."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: architecture
order: 1
language: da
sourceHash: "fc35718b4066450d"
---

# CLI'en og serveragenten

Rediacc består af to dele. CLI-værktøjet `rdc` kører på arbejdsstationen, og Rediacc-agenten kører på hver server. Kun `rdc` installeres manuelt. Alle opgaver startes fra `rdc`.

| | rdc | Rediacc-agent |
|---|-----|-------|
| **Kører på** | Arbejdsstationen | Hver server |
| **Forbinder via** | SSH | Modtager arbejde fra `rdc` |
| **Bruges af** | Alle | Styres af `rdc`, intet at betjene manuelt |
| **Installation** | Installeres manuelt | Installeres og holdes opdateret af `rdc` |

> Det daglige arbejde foregår udelukkende i `rdc`.

## Sådan arbejder de sammen

Hver `rdc`-kommando udfører hele opgaven fra arbejdsstationen:

1. Læser den lokale konfiguration (`~/.config/rediacc/rediacc.json`)
2. Forbinder til serveren over SSH
3. Opdaterer Rediacc-agenten på serveren, hvis der kræves en nyere version
4. Kører handlingen på serveren
5. Returnerer resultatet til terminalen

Forløbet kræver hverken en manuel SSH-session eller en installation på serveren.

## Brug `rdc` til det normale arbejde

Alle almindelige opgaver går gennem `rdc` på arbejdsstationen:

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

Se [Hurtig start](/da/docs/quick-start) for en komplet gennemgang.

Har du brug for en interaktiv shell på en server, så åbn den med `rdc term connect server-1`. Et lille sæt kommandoer til arbejde direkte på serveren, for eksempel nødgendannelse, når arbejdsstationen ikke kan forbinde, står i [Serverreference](/da/docs/server-reference). De kræver root-rettigheder (`sudo`).

## Eksperimentelt: `rdc ops` (lokale VM'er)

`rdc ops` styrer en lokal VM-klynge på arbejdsstationen:

```bash
rdc ops setup              # Install prerequisites (KVM or QEMU)
rdc ops up --basic         # Start a minimal cluster
rdc ops status             # Check VM status
rdc ops ssh --vm-id 1  # SSH into bridge VM
rdc ops ssh --vm-id 1 -c hostname  # Run a command on bridge VM
rdc ops down               # Destroy cluster
```

> Kører gennem den lokale adapter.

Disse kommandoer kører lokalt, ikke over SSH. Se [Eksperimentelle VM'er](/da/docs/experimental-vms) for den fulde dokumentation.

## Om Rediaccfile

En `Rediaccfile` starter og stopper sine tjenester med `renet compose -- ...`, en kommando i Rediacc-agenten. Funktionerne i en Rediaccfile kører på serveren, hvor agenten allerede er installeret, så den samme fil virker på alle maskiner.

Fra arbejdsstationen starter og stopper du workloads med `rdc repo up` og `rdc repo down`.
