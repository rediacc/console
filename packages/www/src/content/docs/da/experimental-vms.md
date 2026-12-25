---
title: "Eksperimentelle VM'er"
description: "Opret en lokal VM-klynge til udvikling og test med rdc ops."
category: "Concepts"
tags:
  - operations
  - containers
subcategory: platform
order: 2
language: da
sourceHash: "5b77a05c88b42191"
---

# Eksperimentelle VM'er

`rdc ops` opretter en lille klynge af virtuelle maskiner på en arbejdsstation. Den kræver ingen cloududbyder og bruger samme infrastruktur som integrationstestene i CI. Typiske anvendelser er at prøve platformen isoleret, fejlfinde konfigurationen af et repository og køre test lokalt.

## Understøttede platforme

| Platform | Backend | Status |
|---|---|---|
| Linux x86_64 | KVM (libvirt) | Testet i CI |
| macOS Intel | QEMU med HVF | Testet i CI |
| Linux ARM64 | KVM (libvirt) | Understøttet, ikke testet i CI |
| macOS Apple Silicon | QEMU med HVF | Understøttet, ikke testet i CI |
| Windows | Hyper-V | Planlagt |

KVM-VM'er bruger bro-netværk og får direkte IP-adresser på `192.168.111.x`. På macOS bruger QEMU netværk i brugertilstand, og SSH går gennem videresendte localhost-porte.

## Opsætning

1. Installer forudsætningerne, eller følg de manuelle trin nedenfor:

   ```bash
   rdc ops setup
   ```

   Manuelt på Linux: `sudo apt install libvirt-daemon-system virtinst qemu-utils xorriso docker.io`, derefter `sudo systemctl enable --now libvirtd`. På macOS: `brew install qemu cdrtools`.

2. Kontrollér dem. Kommandoen melder bestået eller ikke bestået for hver forudsætning:

   ```bash
   rdc ops check
   ```

## Opret og brug en klynge

```bash
rdc ops up --basic                 # minimal cluster: bridge + 1 worker
rdc ops status                     # VM status
rdc ops ssh --vm-id 1              # shell on the bridge
rdc ops ssh --vm-id 1 -c hostname  # run one command
rdc ops down                       # destroy all VMs
```

En fuld `rdc ops up` opretter broen (ID 1) og to workers (ID 11 og 12). `--basic` opretter kun broen og den første worker.

## Valgmuligheder for `rdc ops up`

| Valgmulighed | Virkning |
|---|---|
| `--basic` | Bro og én worker |
| `--lite` | Spring klargøring af VM'er over, opsæt kun SSH-nøgler |
| `--force` | Genopret eksisterende VM'er |
| `--parallel` | Klargør VM'er parallelt |
| `--skip-orchestration` | Kun VM'er, uden Rediaccs tjenester |
| `--backend <kvm\|qemu>` | Tilsidesæt den fundne backend |
| `--os <name>` | OS-image, standard `ubuntu-24.04` |
| `--debug` | Udførligt output |

## VM-størrelse

Broen har 1 CPU, 1.024 MB RAM og en disk på 8 GB. Workers har som standard 2 CPU'er, 4.096 MB og 16 GB. Disse variabler tilsidesætter størrelsen på workers:

| Variabel | Standard | Betydning |
|---|---|---|
| `VM_CPU` | 2 | CPU-kerner pr. worker |
| `VM_RAM` | 4096 | RAM i MB pr. worker |
| `VM_DSK` | 16 | Disk i GB pr. worker |
| `VM_NET_BASE` | `192.168.111` | Netværkspræfiks (kun KVM) |
| `RENET_DATA_DIR` | En skjult mappe i hjemmemappen | Placeringen af VM-diske og konfiguration |

## Fejlfinding

Tilføj `--debug` til en hvilken som helst kommando for at få udførligt output.

- **KVM er ikke tilgængelig:** kontrollér, at `/dev/kvm` findes, aktivér virtualisering i firmwaren, og indlæs `kvm_intel` eller `kvm_amd` med `modprobe`.
- **libvirtd kører ikke:** `sudo systemctl enable --now libvirtd`.
- **QEMU mangler på macOS:** `brew install qemu cdrtools`.
- **VM'er vil ikke starte:** kontrollér den ledige plads på den disk, der indeholder VM-diskene (som standard disken med hjemmemappen), kør `rdc ops check`, derefter `rdc ops down` og `rdc ops up --force`.

## Relateret

- [Systemkrav](/da/docs/requirements)
- [CLI'en og serveragenten](/da/docs/cli-and-server-agent)
- [Kubernetes-klynger](/da/docs/kubernetes-clusters)
