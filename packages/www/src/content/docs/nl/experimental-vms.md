---
title: "Experimentele VM's"
description: "Maak met rdc ops een lokaal VM-cluster voor ontwikkeling en tests."
category: "Concepts"
tags:
  - operations
  - containers
subcategory: platform
order: 2
language: nl
sourceHash: "5b77a05c88b42191"
---

# Experimentele VM's

`rdc ops` maakt een klein cluster van virtuele machines op een werkstation. Er is geen cloudprovider voor nodig en het gebruikt dezelfde infrastructuur als de integratietests in CI. Typische toepassingen zijn het platform geïsoleerd uitproberen, de configuratie van repository's debuggen en tests lokaal uitvoeren.

## Ondersteunde platforms

| Platform | Backend | Status |
|---|---|---|
| Linux x86_64 | KVM (libvirt) | Getest in CI |
| macOS Intel | QEMU met HVF | Getest in CI |
| Linux ARM64 | KVM (libvirt) | Ondersteund, niet in CI getest |
| macOS Apple Silicon | QEMU met HVF | Ondersteund, niet in CI getest |
| Windows | Hyper-V | Gepland |

KVM-VM's gebruiken een bridged netwerk en krijgen directe IP-adressen op `192.168.111.x`. Op macOS gebruikt QEMU een netwerk in user mode, en SSH loopt via doorgestuurde poorten op localhost.

## Instellen

1. Installeer de benodigdheden, of volg de handmatige stappen hieronder:

   ```bash
   rdc ops setup
   ```

   Handmatig, op Linux: `sudo apt install libvirt-daemon-system virtinst qemu-utils xorriso docker.io`, daarna `sudo systemctl enable --now libvirtd`. Op macOS: `brew install qemu cdrtools`.

2. Controleer ze. De opdracht meldt voor elke benodigdheid of de controle slaagt of mislukt:

   ```bash
   rdc ops check
   ```

## Een cluster maken en gebruiken

```bash
rdc ops up --basic                 # minimal cluster: bridge + 1 worker
rdc ops status                     # VM status
rdc ops ssh --vm-id 1              # shell on the bridge
rdc ops ssh --vm-id 1 -c hostname  # run one command
rdc ops down                       # destroy all VMs
```

Een volledige `rdc ops up` maakt de bridge (id 1) en twee workers (id's 11 en 12). `--basic` maakt alleen de bridge en de eerste worker.

## Opties voor `rdc ops up`

| Optie | Effect |
|---|---|
| `--basic` | Bridge en één worker |
| `--lite` | Het inrichten van VM's overslaan, alleen SSH-sleutels instellen |
| `--force` | Bestaande VM's opnieuw aanmaken |
| `--parallel` | VM's parallel inrichten |
| `--skip-orchestration` | Alleen VM's, zonder Rediacc-diensten |
| `--backend <kvm\|qemu>` | Een andere backend gebruiken dan de herkende |
| `--os <name>` | OS-image, standaard `ubuntu-24.04` |
| `--debug` | Uitgebreide uitvoer |

## Grootte van de VM's

De bridge heeft 1 CPU, 1024 MB RAM en een schijf van 8 GB. Workers hebben standaard 2 CPU's, 4096 MB en 16 GB. Met deze variabelen wijzigt u de grootte van de workers:

| Variabele | Standaard | Betekenis |
|---|---|---|
| `VM_CPU` | 2 | CPU-cores per worker |
| `VM_RAM` | 4096 | RAM in MB per worker |
| `VM_DSK` | 16 | Schijf in GB per worker |
| `VM_NET_BASE` | `192.168.111` | Netwerkprefix (alleen KVM) |
| `RENET_DATA_DIR` | Een verborgen map in de thuismap | Locatie van VM-schijven en configuratie |

## Problemen oplossen

Voeg `--debug` toe aan een opdracht voor uitgebreide uitvoer.

- **KVM niet beschikbaar:** controleer of `/dev/kvm` bestaat, schakel virtualisatie in de firmware in en laad `kvm_intel` of `kvm_amd` met `modprobe`.
- **libvirtd draait niet:** `sudo systemctl enable --now libvirtd`.
- **QEMU ontbreekt op macOS:** `brew install qemu cdrtools`.
- **VM's starten niet:** controleer de vrije ruimte op de schijf waarop de VM-schijven staan (standaard de schijf van de thuismap), voer `rdc ops check` uit, daarna `rdc ops down` en `rdc ops up --force`.

## Gerelateerd

- [Vereisten](/nl/docs/requirements)
- [De CLI en de serveragent](/nl/docs/cli-and-server-agent)
- [Kubernetes-clusters](/nl/docs/kubernetes-clusters)
