---
title: "Experimentella virtuella maskiner"
description: "Skapa ett lokalt kluster av virtuella maskiner för utveckling och test med rdc ops."
category: "Concepts"
tags:
  - operations
  - containers
subcategory: platform
order: 2
language: sv
sourceHash: "5b77a05c88b42191"
---

# Experimentella virtuella maskiner

`rdc ops` skapar ett litet kluster av virtuella maskiner på en arbetsstation. Det behövs ingen molnleverantör, och samma infrastruktur används som i integrationstesterna i CI. Vanliga användningar är att prova plattformen isolerat, felsöka konfigurationen av ett repository och köra tester lokalt.

## Plattformsstöd

| Plattform | Backend | Status |
|---|---|---|
| Linux x86_64 | KVM (libvirt) | Testas i CI |
| macOS Intel | QEMU med HVF | Testas i CI |
| Linux ARM64 | KVM (libvirt) | Stöds, testas inte i CI |
| macOS Apple Silicon | QEMU med HVF | Stöds, testas inte i CI |
| Windows | Hyper-V | Planerad |

KVM-maskiner använder bryggat nätverk och får egna IP-adresser i `192.168.111.x`. På macOS använder QEMU nätverk i användarläge, och SSH går genom vidarebefordrade portar på localhost.

## Förbered

1. Installera förutsättningarna, eller följ de manuella stegen nedan:

   ```bash
   rdc ops setup
   ```

   Manuellt på Linux: `sudo apt install libvirt-daemon-system virtinst qemu-utils xorriso docker.io` och sedan `sudo systemctl enable --now libvirtd`. På macOS: `brew install qemu cdrtools`.

2. Verifiera dem. Kommandot visar godkänt eller underkänt för varje förutsättning:

   ```bash
   rdc ops check
   ```

## Skapa och använd ett kluster

```bash
rdc ops up --basic                 # minimal cluster: bridge + 1 worker
rdc ops status                     # VM status
rdc ops ssh --vm-id 1              # shell on the bridge
rdc ops ssh --vm-id 1 -c hostname  # run one command
rdc ops down                       # destroy all VMs
```

Ett fullständigt `rdc ops up` skapar bryggan (ID 1) och två arbetsnoder (ID 11 och 12). `--basic` skapar bara bryggan och den första arbetsnoden.

## Alternativ för `rdc ops up`

| Alternativ | Effekt |
|---|---|
| `--basic` | Brygga och en arbetsnod |
| `--lite` | Hoppa över att skapa virtuella maskiner, konfigurera bara SSH-nycklar |
| `--force` | Skapa om befintliga virtuella maskiner |
| `--parallel` | Skapa virtuella maskiner parallellt |
| `--skip-orchestration` | Bara virtuella maskiner, utan Rediaccs tjänster |
| `--backend <kvm\|qemu>` | Åsidosätt den backend som upptäcktes |
| `--os <name>` | Avbildning av operativsystemet, standard `ubuntu-24.04` |
| `--debug` | Utförliga utdata |

## Storlek på virtuella maskiner

Bryggan har 1 CPU, 1024 MB RAM och en disk på 8 GB. Arbetsnoder har som standard 2 CPU, 4096 MB och 16 GB. Följande variabler åsidosätter arbetsnodernas storlek:

| Variabel | Standard | Betydelse |
|---|---|---|
| `VM_CPU` | 2 | CPU-kärnor per arbetsnod |
| `VM_RAM` | 4096 | RAM i MB per arbetsnod |
| `VM_DSK` | 16 | Disk i GB per arbetsnod |
| `VM_NET_BASE` | `192.168.111` | Nätverksprefix (endast KVM) |
| `RENET_DATA_DIR` | En dold mapp i hemkatalogen | Plats för virtuella diskar och konfiguration |

## Felsökning

Lägg till `--debug` i valfritt kommando för utförliga utdata.

- **KVM är inte tillgängligt:** kontrollera att `/dev/kvm` finns, aktivera virtualisering i den inbyggda programvaran (BIOS/UEFI) och läs in `kvm_intel` eller `kvm_amd` med `modprobe`.
- **libvirtd körs inte:** `sudo systemctl enable --now libvirtd`.
- **QEMU saknas på macOS:** `brew install qemu cdrtools`.
- **De virtuella maskinerna startar inte:** kontrollera ledigt utrymme på den disk där de virtuella diskarna ligger (som standard disken med hemkatalogen), kör `rdc ops check` och sedan `rdc ops down` och `rdc ops up --force`.

## Relaterat

- [Systemkrav](/sv/docs/requirements)
- [CLI:t och serveragenten](/sv/docs/cli-and-server-agent)
- [Kubernetes-kluster](/sv/docs/kubernetes-clusters)
