---
title: "CLI:t och serveragenten"
description: "Vad som körs på arbetsstationen, vad som körs på servern och varför det dagliga arbetet bara behöver rdc."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: architecture
order: 1
language: sv
sourceHash: "fc35718b4066450d"
---

# CLI:t och serveragenten

Rediacc består av två delar. Kommandoradsverktyget `rdc` körs på arbetsstationen, och Rediacc-agenten körs på varje server. Bara `rdc` installeras för hand. Alla uppgifter startas från `rdc`.

| | rdc | Rediacc-agenten |
|---|-----|-------|
| **Körs på** | Arbetsstationen | Varje server |
| **Ansluter via** | SSH | Tar emot arbete från `rdc` |
| **Används av** | Alla | Styrs av `rdc`, inget att sköta för hand |
| **Installation** | Installeras för hand | Installeras och hålls uppdaterad av `rdc` |

> Det dagliga arbetet sker helt i `rdc`.

## Så arbetar de tillsammans

Varje `rdc`-kommando gör hela jobbet från arbetsstationen:

1. Läser den lokala konfigurationen (`~/.config/rediacc/rediacc.json`)
2. Ansluter till servern över SSH
3. Uppdaterar Rediacc-agenten på servern om en nyare version behövs
4. Kör åtgärden på servern
5. Returnerar resultatet till terminalen

Ingen manuell SSH-session och inget installationssteg på servern ingår i arbetsflödet.

## Använd `rdc` för det vanliga arbetet

Alla vanliga uppgifter går via `rdc` på arbetsstationen:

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

En fullständig genomgång finns i [Snabbstart](/sv/docs/quick-start).

För ett interaktivt skal på en server öppnar `rdc term connect server-1` ett sådant. En liten uppsättning kommandon för att arbeta direkt på servern, till exempel för nödåterställning när arbetsstationen inte kan ansluta, finns i [Serverreferensen](/sv/docs/server-reference). De kräver root-behörighet (`sudo`).

## Experimentellt: `rdc ops` (lokala virtuella maskiner)

`rdc ops` hanterar ett lokalt VM-kluster på arbetsstationen:

```bash
rdc ops setup              # Install prerequisites (KVM or QEMU)
rdc ops up --basic         # Start a minimal cluster
rdc ops status             # Check VM status
rdc ops ssh --vm-id 1  # SSH into bridge VM
rdc ops ssh --vm-id 1 -c hostname  # Run a command on bridge VM
rdc ops down               # Destroy cluster
```

> Körs genom den lokala adaptern.

Dessa kommandon körs lokalt, inte över SSH. Fullständig dokumentation finns i [Experimentella virtuella maskiner](/sv/docs/experimental-vms).

## Om Rediaccfile

En `Rediaccfile` startar och stoppar sina tjänster med `renet compose -- ...`, ett kommando i Rediacc-agenten. Funktionerna i Rediaccfile körs på servern, där agenten redan är installerad, så samma fil fungerar på alla maskiner.

Från arbetsstationen startar och stoppar du arbetslaster med `rdc repo up` och `rdc repo down`.
