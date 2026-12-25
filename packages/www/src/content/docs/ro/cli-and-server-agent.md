---
title: "CLI și agentul de pe server"
description: "Ce rulează pe stația de lucru, ce rulează pe server și de ce pentru munca de zi cu zi este nevoie doar de rdc."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: architecture
order: 1
language: ro
sourceHash: "fc35718b4066450d"
---

# CLI și agentul de pe server

Rediacc are două părți. CLI-ul `rdc` rulează pe stația de lucru, iar agentul Rediacc rulează pe fiecare server. Numai `rdc` se instalează manual. Fiecare sarcină se pornește din `rdc`.

| | rdc | Agentul Rediacc |
|---|-----|-------|
| **Rulează pe** | Stația de lucru | Fiecare server |
| **Se conectează prin** | SSH | Primește sarcini de la `rdc` |
| **Folosit de** | Toată lumea | Controlat de `rdc`, nu trebuie operat manual |
| **Instalare** | Instalat manual | Instalat și ținut la zi de `rdc` |

> Munca de zi cu zi se face în întregime în `rdc`.

## Cum lucrează împreună

Fiecare comandă `rdc` face totul de pe stația de lucru:

1. Citește configurația locală (`~/.config/rediacc/rediacc.json`)
2. Se conectează la server prin SSH
3. Actualizează agentul Rediacc de pe server dacă este nevoie de o versiune mai nouă
4. Rulează operațiunea pe server
5. Returnează rezultatul în terminal

Fluxul de lucru nu cere nicio sesiune SSH manuală și niciun pas de instalare pe server.

## Folosiți `rdc` pentru lucrul obișnuit

Toate sarcinile obișnuite trec prin `rdc` pe stația de lucru:

```bash
# Configurați un server nou
rdc machine setup server-1

# Creați și porniți un depozit
rdc repo create my-app -m server-1 --size 10G
rdc repo up my-app

# Opriți un depozit
rdc repo down my-app

# Verificați starea sistemului
rdc machine health server-1
```

Consultați [Pornire rapidă](/ro/docs/quick-start) pentru un parcurs complet.

Pentru un shell interactiv pe un server, `rdc term connect server-1` deschide unul. Un set mic de comenzi pentru lucrul direct pe server, cum ar fi recuperarea de urgență când stația de lucru nu se poate conecta, este descris în [Referința serverului](/ro/docs/server-reference). Ele necesită drepturi de root (`sudo`).

## Experimental: `rdc ops` (mașini virtuale locale)

`rdc ops` gestionează un cluster local de mașini virtuale pe stația de lucru:

```bash
rdc ops setup              # Install prerequisites (KVM or QEMU)
rdc ops up --basic         # Start a minimal cluster
rdc ops status             # Check VM status
rdc ops ssh --vm-id 1  # SSH into bridge VM
rdc ops ssh --vm-id 1 -c hostname  # Run a command on bridge VM
rdc ops down               # Destroy cluster
```

> Rulează prin adaptorul local.

Aceste comenzi rulează local, nu prin SSH. Consultați [Mașini virtuale experimentale](/ro/docs/experimental-vms) pentru documentația completă.

## Notă despre Rediaccfile

Un `Rediaccfile` își pornește și își oprește serviciile cu `renet compose -- ...`, o comandă a agentului Rediacc. Funcțiile din Rediaccfile rulează pe server, unde agentul este deja instalat, deci același fișier funcționează pe orice sistem.

De pe stația de lucru, porniți și opriți sarcinile de lucru cu `rdc repo up` și `rdc repo down`.
