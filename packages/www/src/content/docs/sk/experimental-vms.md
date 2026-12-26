---
title: "Experimentálne VM"
description: "Vytvorte lokálny klaster VM na vývoj a testovanie pomocou rdc ops."
category: "Concepts"
tags:
  - operations
  - containers
subcategory: platform
order: 2
language: sk
sourceHash: "5b77a05c88b42191"
---

# Experimentálne VM

`rdc ops` vytvorí na pracovnej stanici malý klaster virtuálnych strojov. Nepotrebuje poskytovateľa cloudu a používa rovnakú infraštruktúru ako integračné testy v CI. Bežne slúži na vyskúšanie platformy v izolácii, ladenie konfigurácie repozitára a lokálne spúšťanie testov.

## Podporované platformy

| Platforma | Backend | Stav |
|---|---|---|
| Linux x86_64 | KVM (libvirt) | Testované v CI |
| macOS Intel | QEMU s HVF | Testované v CI |
| Linux ARM64 | KVM (libvirt) | Podporované, netestované v CI |
| macOS Apple Silicon | QEMU s HVF | Podporované, netestované v CI |
| Windows | Hyper-V | Plánované |

VM na KVM používajú premostenú sieť a dostávajú priame IP adresy v rozsahu `192.168.111.x`. Na systéme macOS používa QEMU sieť v používateľskom režime a SSH prechádza cez presmerované porty na localhost.

## Príprava

1. Nainštalujte potrebné súčasti, alebo postupujte podľa ručných krokov nižšie:

   ```bash
   rdc ops setup
   ```

   Ručne na systéme Linux: `sudo apt install libvirt-daemon-system virtinst qemu-utils xorriso docker.io` a potom `sudo systemctl enable --now libvirtd`. Na systéme macOS: `brew install qemu cdrtools`.

2. Overte ich. Príkaz pri každej súčasti oznámi, či prešla:

   ```bash
   rdc ops check
   ```

## Vytvorenie a používanie klastra

```bash
rdc ops up --basic                 # minimal cluster: bridge + 1 worker
rdc ops status                     # VM status
rdc ops ssh --vm-id 1              # shell on the bridge
rdc ops ssh --vm-id 1 -c hostname  # run one command
rdc ops down                       # destroy all VMs
```

Úplný príkaz `rdc ops up` vytvorí bridge (ID 1) a dva pracovné uzly (ID 11 a 12). `--basic` vytvorí iba bridge a prvý pracovný uzol.

## Voľby pre `rdc ops up`

| Voľba | Účinok |
|---|---|
| `--basic` | Bridge a jeden pracovný uzol |
| `--lite` | Vynechá vytváranie VM, iba nastaví kľúče SSH |
| `--force` | Nanovo vytvorí existujúce VM |
| `--parallel` | Vytvára VM súbežne |
| `--skip-orchestration` | Iba VM, bez služieb Rediacc |
| `--backend <kvm\|qemu>` | Prepíše zistený backend |
| `--os <name>` | Obraz operačného systému, predvolene `ubuntu-24.04` |
| `--debug` | Podrobný výstup |

## Veľkosť VM

Bridge má 1 CPU, 1024 MB RAM a 8 GB disk. Pracovné uzly majú predvolene 2 CPU, 4096 MB a 16 GB. Veľkosť pracovných uzlov prepíšete týmito premennými:

| Premenná | Predvolená hodnota | Význam |
|---|---|---|
| `VM_CPU` | 2 | Jadrá CPU na pracovný uzol |
| `VM_RAM` | 4096 | RAM v MB na pracovný uzol |
| `VM_DSK` | 16 | Disk v GB na pracovný uzol |
| `VM_NET_BASE` | `192.168.111` | Sieťový prefix (iba KVM) |
| `RENET_DATA_DIR` | Skrytý priečinok v domovskom adresári | Umiestnenie diskov a konfigurácie VM |

## Riešenie problémov

Podrobný výstup získate pridaním `--debug` k ľubovoľnému príkazu.

- **KVM nie je dostupné:** skontrolujte, či existuje `/dev/kvm`, zapnite virtualizáciu vo firmvéri a načítajte `kvm_intel` alebo `kvm_amd` pomocou `modprobe`.
- **libvirtd nebeží:** `sudo systemctl enable --now libvirtd`.
- **Na systéme macOS chýba QEMU:** `brew install qemu cdrtools`.
- **VM sa nespustia:** skontrolujte voľné miesto na disku, na ktorom sú disky VM (predvolene je to disk s domovským adresárom), spustite `rdc ops check`, potom `rdc ops down` a `rdc ops up --force`.

## Súvisiace

- [Požiadavky](/sk/docs/requirements)
- [CLI a serverový agent](/sk/docs/cli-and-server-agent)
- [Klastre Kubernetes](/sk/docs/kubernetes-clusters)
