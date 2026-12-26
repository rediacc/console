---
title: "La CLI e l'agente server"
description: "Cosa gira sulla workstation, cosa gira sul server e perché per il lavoro quotidiano basta rdc."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: architecture
order: 1
language: it
sourceHash: "fc35718b4066450d"
sourceCommit: "c2b666acb2624f552dd9dc3e32771ae87f056860"
---

# La CLI e l'agente server

Rediacc ha due parti. La CLI `rdc` gira sulla workstation, e l'agente Rediacc gira su ogni server. Solo `rdc` si installa a mano. Ogni attività parte da `rdc`.

| | rdc | Agente Rediacc |
|---|-----|-------|
| **Viene eseguito su** | La workstation | Ogni server |
| **Si connette tramite** | SSH | Riceve il lavoro da `rdc` |
| **Usato da** | Tutti | Guidato da `rdc`, niente da gestire a mano |
| **Installazione** | Si installa a mano | Installato e mantenuto aggiornato da `rdc` |

> Il lavoro quotidiano si svolge interamente in `rdc`.

## Come Lavorano Insieme

Ogni comando `rdc` svolge l'intero lavoro dalla workstation:

1. Legge la configurazione locale (`~/.config/rediacc/rediacc.json`)
2. Si connette al server tramite SSH
3. Aggiorna l'agente Rediacc sul server se serve una versione più recente
4. Esegue l'operazione sul server
5. Restituisce il risultato al terminale

Il flusso di lavoro non prevede sessioni SSH manuali né passaggi di installazione sul server.

## Usa `rdc` per il Lavoro Normale

Tutti i compiti comuni passano attraverso `rdc` sulla workstation:

```bash
# Configura un nuovo server
rdc machine setup server-1

# Crea e avvia una repository
rdc repo create my-app -m server-1 --size 10G
rdc repo up my-app

# Ferma una repository
rdc repo down my-app

# Controlla la salute della macchina
rdc machine health server-1
```

Vedi il [Quick Start](/it/docs/quick-start) per una guida completa.

Per una shell interattiva su un server, `rdc term connect server-1` ne apre una. Un piccolo insieme di comandi per lavorare direttamente sul server, come il ripristino di emergenza quando la workstation non riesce a connettersi, è elencato in [Server Reference](/it/docs/server-reference). Richiedono privilegi root (`sudo`).

## Sperimentale: `rdc ops` (VM Locali)

`rdc ops` gestisce un cluster di VM locale sulla workstation:

```bash
rdc ops setup              # Installa i prerequisiti (KVM o QEMU)
rdc ops up --basic         # Avvia un cluster minimo
rdc ops status             # Controlla lo stato delle VM
rdc ops ssh --vm-id 1  # SSH nella VM bridge
rdc ops ssh --vm-id 1 -c hostname  # Esegui un comando sulla VM bridge
rdc ops down               # Distruggi il cluster
```

> Funziona tramite l'adapter locale.

Questi comandi vengono eseguiti in locale, non tramite SSH. Vedi [Experimental VMs](/it/docs/experimental-vms) per la documentazione completa.

## Nota sul Rediaccfile

Un `Rediaccfile` avvia e ferma i propri servizi con `renet compose -- ...`, un comando dell'agente Rediacc. Le funzioni Rediaccfile vengono eseguite sul server, dove l'agente è già installato, quindi lo stesso file funziona su ogni macchina.

Dalla workstation, avvia e ferma i carichi di lavoro con `rdc repo up` e `rdc repo down`.
