---
title: "A CLI és a kiszolgálón futó ügynök"
description: "Mi fut a munkaállomáson, mi a kiszolgálón, és miért elég a mindennapi munkához az rdc."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: architecture
order: 1
language: hu
sourceHash: "fc35718b4066450d"
---

# A CLI és a kiszolgálón futó ügynök

A Rediacc két részből áll. Az `rdc` CLI a munkaállomáson, a Rediacc-ügynök pedig minden egyes kiszolgálón fut. Kézzel csak az `rdc` programot kell telepíteni. Minden feladat az `rdc` programból indul.

| | rdc | Rediacc-ügynök |
|---|-----|-------|
| **Hol fut** | A munkaállomáson | Minden kiszolgálón |
| **Hogyan kapcsolódik** | SSH-n | Az `rdc` programtól kapja a munkát |
| **Ki használja** | Mindenki | Az `rdc` vezérli, kézzel nem kell kezelni |
| **Telepítés** | Kézzel kell telepíteni | Az `rdc` telepíti és tartja naprakészen |

> A mindennapi munka teljes egészében az `rdc` programban zajlik.

## Hogyan működnek együtt

Minden `rdc` parancs a teljes feladatot elvégzi a munkaállomásról:

1. Beolvassa a helyi konfigurációt (`~/.config/rediacc/rediacc.json`)
2. SSH-n csatlakozik a kiszolgálóhoz
3. Ha újabb verzió kell, frissíti a Rediacc-ügynököt a kiszolgálón
4. Lefuttatja a műveletet a kiszolgálón
5. Visszaadja az eredményt a terminálnak

A munkafolyamatnak nem része sem kézi SSH-munkamenet, sem kiszolgálóoldali telepítési lépés.

## A szokásos munkához az `rdc` programot használja

Minden gyakori feladat a munkaállomáson futó `rdc` programon keresztül végezhető el:

```bash
# Új kiszolgáló beállítása
rdc machine setup server-1

# Adattár létrehozása és elindítása
rdc repo create my-app -m server-1 --size 10G
rdc repo up my-app

# Adattár leállítása
rdc repo down my-app

# A gép állapotának ellenőrzése
rdc machine health server-1
```

A teljes végigvezetést a [Gyors kezdés](/hu/docs/quick-start) oldalon találja.

Ha interaktív shellre van szüksége egy kiszolgálón, az `rdc term connect server-1` paranccsal nyithat egyet. Néhány parancs közvetlenül a kiszolgálón végzett munkára való, például vészhelyzeti helyreállításra, amikor a munkaállomás nem tud csatlakozni. Ezeket a [Kiszolgálóreferencia](/hu/docs/server-reference) oldal sorolja fel. Használatukhoz root jogosultság kell (`sudo`).

## Kísérleti: `rdc ops` (helyi virtuális gépek)

Az `rdc ops` egy helyi virtuálisgép-fürtöt kezel a munkaállomáson:

```bash
rdc ops setup              # Install prerequisites (KVM or QEMU)
rdc ops up --basic         # Start a minimal cluster
rdc ops status             # Check VM status
rdc ops ssh --vm-id 1  # SSH into bridge VM
rdc ops ssh --vm-id 1 -c hostname  # Run a command on bridge VM
rdc ops down               # Destroy cluster
```

> A helyi adapteren keresztül fut.

Ezek a parancsok helyben futnak, nem SSH-n. A teljes dokumentációt lásd: [Kísérleti virtuális gépek](/hu/docs/experimental-vms).

## Megjegyzés a Rediaccfile-hoz

A `Rediaccfile` a `renet compose -- ...` paranccsal, a Rediacc-ügynök parancsával indítja és állítja le a szolgáltatásait. A Rediaccfile függvényei a kiszolgálón futnak, ahol a Rediacc-ügynök már telepítve van, ezért ugyanaz a fájl minden gépen működik.

A munkaállomásról a munkaterheléseket az `rdc repo up` és az `rdc repo down` paranccsal indítsa el és állítsa le.
