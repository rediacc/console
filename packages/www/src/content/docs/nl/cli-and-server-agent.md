---
title: "De CLI en de serveragent"
description: "Wat op het werkstation draait, wat op de server draait en waarom u voor het dagelijkse werk alleen rdc nodig heeft."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: architecture
order: 1
language: nl
sourceHash: "fc35718b4066450d"
---

# De CLI en de serveragent

Rediacc bestaat uit twee delen. De CLI `rdc` draait op het werkstation en de Rediacc-agent draait op elke server. Alleen `rdc` installeert u zelf. Elke taak start u vanuit `rdc`.

| | rdc | Rediacc-agent |
|---|-----|-------|
| **Draait op** | Het werkstation | Elke server |
| **Verbindt via** | SSH | Krijgt werk van `rdc` |
| **Gebruikt door** | Iedereen | Aangestuurd door `rdc`, niets om zelf te bedienen |
| **Installatie** | Zelf geïnstalleerd | Geïnstalleerd en bijgewerkt door `rdc` |

> Het dagelijkse werk gebeurt volledig in `rdc`.

## Hoe ze samenwerken

Elke `rdc`-opdracht doet de hele taak vanaf het werkstation:

1. Leest de lokale configuratie (`~/.config/rediacc/rediacc.json`)
2. Verbindt met de server via SSH
3. Werkt de Rediacc-agent op de server bij als een nieuwere versie nodig is
4. Voert de bewerking op de server uit
5. Geeft het resultaat terug in de terminal

U hoeft geen handmatige SSH-sessie te openen en op de server niets te installeren.

## Gebruik `rdc` voor het gewone werk

Alle gangbare taken lopen via `rdc` op het werkstation:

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

Zie [Snel aan de slag](/nl/docs/quick-start) voor een volledige rondleiding.

Met `rdc term connect server-1` opent u een interactieve shell op een server. Een kleine set opdrachten om rechtstreeks op de server te werken, zoals noodherstel wanneer het werkstation geen verbinding kan maken, staat in de [Serverreferentie](/nl/docs/server-reference). Daarvoor zijn rootrechten (`sudo`) nodig.

## Experimenteel: `rdc ops` (lokale VM's)

`rdc ops` beheert een lokaal VM-cluster op het werkstation:

```bash
rdc ops setup              # Install prerequisites (KVM or QEMU)
rdc ops up --basic         # Start a minimal cluster
rdc ops status             # Check VM status
rdc ops ssh --vm-id 1  # SSH into bridge VM
rdc ops ssh --vm-id 1 -c hostname  # Run a command on bridge VM
rdc ops down               # Destroy cluster
```

> Loopt via de lokale adapter.

Deze opdrachten draaien lokaal, niet via SSH. Zie [Experimentele VM's](/nl/docs/experimental-vms) voor de volledige documentatie.

## Opmerking over de Rediaccfile

Een `Rediaccfile` start en stopt zijn diensten met `renet compose -- ...`, een opdracht van de Rediacc-agent. De functies in de Rediaccfile draaien op de server, waar de agent al is geïnstalleerd, dus hetzelfde bestand werkt op elke machine.

Start en stop workloads vanaf het werkstation met `rdc repo up` en `rdc repo down`.
