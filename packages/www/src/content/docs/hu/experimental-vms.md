---
title: "Kísérleti virtuális gépek"
description: "Hozzon létre helyi virtuálisgép-fürtöt fejlesztéshez és teszteléshez az rdc ops paranccsal."
category: "Concepts"
tags:
  - operations
  - containers
subcategory: platform
order: 2
language: hu
sourceHash: "5b77a05c88b42191"
---

# Kísérleti virtuális gépek

Az `rdc ops` egy kis virtuálisgép-fürtöt hoz létre egy munkaállomáson. Nem kell hozzá felhőszolgáltató, és ugyanazt az infrastruktúrát használja, mint a CI integrációs tesztjei. Jellemző felhasználása a platform elkülönített kipróbálása, az adattár-konfiguráció hibakeresése és a tesztek helyi futtatása.

## Platformtámogatás

| Platform | Háttérrendszer | Állapot |
|---|---|---|
| Linux x86_64 | KVM (libvirt) | CI-ben tesztelt |
| macOS Intel | QEMU HVF-fel | CI-ben tesztelt |
| Linux ARM64 | KVM (libvirt) | Támogatott, CI-ben nem tesztelt |
| macOS Apple Silicon | QEMU HVF-fel | Támogatott, CI-ben nem tesztelt |
| Windows | Hyper-V | Tervezett |

A KVM virtuális gépek hidalt hálózatot használnak, és közvetlen IP-címet kapnak a `192.168.111.x` tartományban. macOS-en a QEMU felhasználói módú hálózatot használ, az SSH pedig továbbított localhost-portokon halad.

## Beállítás

1. Telepítse az előfeltételeket, vagy kövesse az alábbi kézi lépéseket:

   ```bash
   rdc ops setup
   ```

   Kézzel, Linuxon: `sudo apt install libvirt-daemon-system virtinst qemu-utils xorriso docker.io`, majd `sudo systemctl enable --now libvirtd`. macOS-en: `brew install qemu cdrtools`.

2. Ellenőrizze őket. A parancs minden előfeltételnél jelzi, hogy megfelelt-e:

   ```bash
   rdc ops check
   ```

## Fürt létrehozása és használata

```bash
rdc ops up --basic                 # minimal cluster: bridge + 1 worker
rdc ops status                     # VM status
rdc ops ssh --vm-id 1              # shell on the bridge
rdc ops ssh --vm-id 1 -c hostname  # run one command
rdc ops down                       # destroy all VMs
```

A teljes `rdc ops up` létrehozza a hidat (1-es azonosító) és két munkagépet (11-es és 12-es azonosító). A `--basic` csak a hidat és az első munkagépet hozza létre.

## Az `rdc ops up` kapcsolói

| Kapcsoló | Hatás |
|---|---|
| `--basic` | Híd és egy munkagép |
| `--lite` | A virtuális gépek kiépítésének kihagyása, csak az SSH-kulcsok beállítása |
| `--force` | A meglévő virtuális gépek újbóli létrehozása |
| `--parallel` | A virtuális gépek párhuzamos kiépítése |
| `--skip-orchestration` | Csak virtuális gépek, Rediacc szolgáltatások nélkül |
| `--backend <kvm\|qemu>` | Az észlelt háttérrendszer felülbírálása |
| `--os <name>` | Operációsrendszer-lemezkép, alapértelmezés: `ubuntu-24.04` |
| `--debug` | Részletes kimenet |

## A virtuális gép mérete

A hídnak 1 CPU-ja, 1024 MB RAM-ja és 8 GB lemeze van. A munkagépek alapértelmezése 2 CPU, 4096 MB és 16 GB. Ezek a változók írják felül a munkagépek méretét:

| Változó | Alapérték | Jelentés |
|---|---|---|
| `VM_CPU` | 2 | CPU-magok munkagépenként |
| `VM_RAM` | 4096 | RAM MB-ban munkagépenként |
| `VM_DSK` | 16 | Lemez GB-ban munkagépenként |
| `VM_NET_BASE` | `192.168.111` | Hálózati előtag (csak KVM) |
| `RENET_DATA_DIR` | Egy rejtett mappa a kezdőkönyvtárban | A virtuális gépek lemezeinek és konfigurációjának helye |

## Hibaelhárítás

Részletes kimenethez adja hozzá bármelyik parancshoz a `--debug` kapcsolót.

- **A KVM nem érhető el:** ellenőrizze, hogy létezik-e a `/dev/kvm`, engedélyezze a virtualizációt a firmware-ben, és töltse be a `kvm_intel` vagy a `kvm_amd` modult a `modprobe` paranccsal.
- **A libvirtd nem fut:** `sudo systemctl enable --now libvirtd`.
- **A QEMU hiányzik macOS-en:** `brew install qemu cdrtools`.
- **A virtuális gépek nem indulnak el:** ellenőrizze a szabad helyet azon a lemezen, amely a virtuális gépek lemezeit tárolja (alapértelmezés szerint ez a kezdőkönyvtár lemeze), futtassa az `rdc ops check` parancsot, majd az `rdc ops down` és az `rdc ops up --force` parancsot.

## Kapcsolódó oldalak

- [Követelmények](/hu/docs/requirements)
- [A CLI és a kiszolgálón futó ügynök](/hu/docs/cli-and-server-agent)
- [Kubernetes-fürtök](/hu/docs/kubernetes-clusters)
