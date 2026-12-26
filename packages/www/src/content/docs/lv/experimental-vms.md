---
title: "Eksperimentālās virtuālās mašīnas"
description: "Izveidojiet lokālu virtuālo mašīnu klasteri izstrādei un testēšanai ar rdc ops."
category: "Concepts"
tags:
  - operations
  - containers
subcategory: platform
order: 2
language: lv
sourceHash: "5b77a05c88b42191"
---

# Eksperimentālās virtuālās mašīnas

`rdc ops` darbstacijā izveido nelielu virtuālo mašīnu klasteri. Mākoņpakalpojumu sniedzējs nav vajadzīgs, un tiek izmantota tā pati infrastruktūra, kas integrācijas testos CI vidē. Tipiski lietojumi ir platformas izmēģināšana izolēti, repozitorija konfigurācijas atkļūdošana un testu palaišana lokāli.

## Atbalstītās platformas

| Platforma | Aizmugursistēma | Statuss |
|---|---|---|
| Linux x86_64 | KVM (libvirt) | Testēts CI |
| macOS Intel | QEMU ar HVF | Testēts CI |
| Linux ARM64 | KVM (libvirt) | Atbalstīts, CI netestē |
| macOS Apple Silicon | QEMU ar HVF | Atbalstīts, CI netestē |
| Windows | Hyper-V | Plānots |

KVM virtuālās mašīnas izmanto tiltotu tīklu un saņem tiešas IP adreses diapazonā `192.168.111.x`. macOS sistēmā QEMU izmanto lietotāja režīma tīklu, un SSH iet caur pāradresētiem localhost portiem.

## Iestatīšana

1. Instalējiet priekšnosacījumus vai veiciet tālāk dotos manuālos soļus:

   ```bash
   rdc ops setup
   ```

   Manuāli Linux sistēmā: `sudo apt install libvirt-daemon-system virtinst qemu-utils xorriso docker.io`, tad `sudo systemctl enable --now libvirtd`. macOS sistēmā: `brew install qemu cdrtools`.

2. Pārbaudiet tos. Komanda par katru priekšnosacījumu parāda, vai tas ir izpildīts:

   ```bash
   rdc ops check
   ```

## Klastera izveide un lietošana

```bash
rdc ops up --basic                 # minimal cluster: bridge + 1 worker
rdc ops status                     # VM status
rdc ops ssh --vm-id 1              # shell on the bridge
rdc ops ssh --vm-id 1 -c hostname  # run one command
rdc ops down                       # destroy all VMs
```

`rdc ops up` bez opcijām izveido tiltu (ID 1) un divus darba mezglus (ID 11 un 12). `--basic` izveido tikai tiltu un pirmo darba mezglu.

## Komandas `rdc ops up` opcijas

| Opcija | Ko dara |
|---|---|
| `--basic` | Tilts un viens darba mezgls |
| `--lite` | Neveidot virtuālās mašīnas, iestatīt tikai SSH atslēgas |
| `--force` | Izveidot esošās virtuālās mašīnas no jauna |
| `--parallel` | Veidot virtuālās mašīnas paralēli |
| `--skip-orchestration` | Tikai virtuālās mašīnas, bez Rediacc pakalpojumiem |
| `--backend <kvm\|qemu>` | Aizstāt noteikto aizmugursistēmu |
| `--os <name>` | OS attēls, noklusējums `ubuntu-24.04` |
| `--debug` | Detalizēta izvade |

## Virtuālās mašīnas lielums

Tiltam ir 1 procesora kodols, 1024 MB RAM un 8 GB disks. Darba mezgliem pēc noklusējuma ir 2 kodoli, 4096 MB un 16 GB. Šie mainīgie aizstāj darba mezgla lielumu:

| Mainīgais | Noklusējums | Nozīme |
|---|---|---|
| `VM_CPU` | 2 | Procesora kodoli katram darba mezglam |
| `VM_RAM` | 4096 | RAM (MB) katram darba mezglam |
| `VM_DSK` | 16 | Disks (GB) katram darba mezglam |
| `VM_NET_BASE` | `192.168.111` | Tīkla prefikss (tikai KVM) |
| `RENET_DATA_DIR` | Slēpta mape mājas direktorijā | Virtuālo mašīnu disku un konfigurācijas atrašanās vieta |

## Problēmu novēršana

Detalizētai izvadei jebkurai komandai pievienojiet `--debug`.

- **KVM nav pieejams:** pārbaudiet, vai pastāv `/dev/kvm`, ieslēdziet virtualizāciju aparātprogrammatūrā un ielādējiet `kvm_intel` vai `kvm_amd` ar `modprobe`.
- **libvirtd nedarbojas:** `sudo systemctl enable --now libvirtd`.
- **macOS trūkst QEMU:** `brew install qemu cdrtools`.
- **Virtuālās mašīnas nestartē:** pārbaudiet brīvo vietu diskā, kurā atrodas virtuālo mašīnu diski (pēc noklusējuma tas ir mājas direktorija disks), izpildiet `rdc ops check`, tad `rdc ops down` un `rdc ops up --force`.

## Saistītās lapas

- [Prasības](/lv/docs/requirements)
- [CLI un servera aģents](/lv/docs/cli-and-server-agent)
- [Kubernetes klasteri](/lv/docs/kubernetes-clusters)
