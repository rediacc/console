---
title: "Experimentální virtuální stroje"
description: "Vytvořte pomocí rdc ops místní cluster virtuálních strojů pro vývoj a testování."
category: "Concepts"
tags:
  - operations
  - containers
subcategory: platform
order: 2
language: cs
sourceHash: "5b77a05c88b42191"
---

# Experimentální virtuální stroje

`rdc ops` vytvoří na pracovní stanici malý cluster virtuálních strojů. Nepotřebuje žádného poskytovatele cloudu a používá stejnou infrastrukturu jako integrační testy v CI. Obvykle slouží k vyzkoušení platformy v izolaci, k ladění konfigurace repozitářů a ke spouštění testů na místním stroji.

## Podporované platformy

| Platforma | Backend | Stav |
|---|---|---|
| Linux x86_64 | KVM (libvirt) | Testováno v CI |
| macOS Intel | QEMU s HVF | Testováno v CI |
| Linux ARM64 | KVM (libvirt) | Podporováno, netestováno v CI |
| macOS Apple Silicon | QEMU s HVF | Podporováno, netestováno v CI |
| Windows | Hyper-V | Plánováno |

Virtuální stroje KVM používají přemostěnou síť a dostávají přímé IP adresy z `192.168.111.x`. V macOS používá QEMU síť v uživatelském režimu a SSH vede přes přesměrované porty na localhost.

## Nastavení

1. Nainstalujte potřebné součásti, nebo postupujte ručně podle kroků níže:

   ```bash
   rdc ops setup
   ```

   Ručně v Linuxu: `sudo apt install libvirt-daemon-system virtinst qemu-utils xorriso docker.io` a potom `sudo systemctl enable --now libvirtd`. V macOS: `brew install qemu cdrtools`.

2. Ověřte je. Příkaz u každé součásti oznámí, zda prošla, nebo selhala:

   ```bash
   rdc ops check
   ```

## Vytvoření a používání clusteru

```bash
rdc ops up --basic                 # minimal cluster: bridge + 1 worker
rdc ops status                     # VM status
rdc ops ssh --vm-id 1              # shell on the bridge
rdc ops ssh --vm-id 1 -c hostname  # run one command
rdc ops down                       # destroy all VMs
```

Úplné `rdc ops up` vytvoří bridge (ID 1) a dva pracovní uzly (ID 11 a 12). `--basic` vytvoří jen bridge a první pracovní uzel.

## Volby příkazu `rdc ops up`

| Volba | Účinek |
|---|---|
| `--basic` | Bridge a jeden pracovní uzel |
| `--lite` | Přeskočí vytváření virtuálních strojů, jen nastaví klíče SSH |
| `--force` | Znovu vytvoří existující virtuální stroje |
| `--parallel` | Vytváří virtuální stroje souběžně |
| `--skip-orchestration` | Jen virtuální stroje, bez služeb Rediacc |
| `--backend <kvm\|qemu>` | Použije zadaný backend místo zjištěného |
| `--os <name>` | Obraz operačního systému, výchozí `ubuntu-24.04` |
| `--debug` | Podrobný výstup |

## Velikost virtuálních strojů

Bridge má 1 CPU, 1024 MB RAM a 8GB disk. Pracovní uzly mají ve výchozím stavu 2 CPU, 4096 MB a 16 GB. Tyto proměnné velikost pracovních uzlů přepisují:

| Proměnná | Výchozí hodnota | Význam |
|---|---|---|
| `VM_CPU` | 2 | Počet jader CPU na pracovní uzel |
| `VM_RAM` | 4096 | RAM v MB na pracovní uzel |
| `VM_DSK` | 16 | Disk v GB na pracovní uzel |
| `VM_NET_BASE` | `192.168.111` | Síťový prefix (jen KVM) |
| `RENET_DATA_DIR` | Skrytá složka v domovském adresáři | Umístění disků a konfigurace virtuálních strojů |

## Řešení potíží

Pro podrobný výstup přidejte k libovolnému příkazu `--debug`.

- **KVM není dostupné:** zkontrolujte, že existuje `/dev/kvm`, zapněte virtualizaci ve firmwaru a načtěte `kvm_intel` nebo `kvm_amd` pomocí `modprobe`.
- **libvirtd neběží:** `sudo systemctl enable --now libvirtd`.
- **V macOS chybí QEMU:** `brew install qemu cdrtools`.
- **Virtuální stroje se nespustí:** zkontrolujte volné místo na disku, na kterém leží disky virtuálních strojů (ve výchozím nastavení disk s domovským adresářem), spusťte `rdc ops check` a potom `rdc ops down` a `rdc ops up --force`.

## Související

- [Požadavky](/cs/docs/requirements)
- [CLI a serverový agent](/cs/docs/cli-and-server-agent)
- [Clustery Kubernetes](/cs/docs/kubernetes-clusters)
