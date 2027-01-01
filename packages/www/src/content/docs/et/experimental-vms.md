---
title: "Eksperimentaalsed VM-id ülevaade"
description: "Loo kohalik VM-klaster arenduseks ja testimiseks käsuga rdc ops."
category: "Concepts"
tags:
  - operations
  - containers
subcategory: platform
order: 2
language: et
sourceHash: "5b77a05c88b42191"
sourceCommit: "c2b666acb2624f552dd9dc3e32771ae87f056860"
---

# Eksperimentaalsed VM-id

`rdc ops` loob töökohas väikese virtuaalmasinate klastri. See ei vaja pilveteenuse pakkujat ja kasutab sama infrastruktuuri nagu CI integratsioonitestid. Tüüpilised kasutused on platvormi proovimine eraldatuna, hoidla seadistuse silumine ja testide kohalik käivitamine.

## Platvormi tugi

| Platvorm | Taustaprogramm | Olek |
|---|---|---|
| Linux x86_64 | KVM (libvirt) | Testitud CI-s |
| macOS Intel | QEMU koos HVF-iga | Testitud CI-s |
| Linux ARM64 | KVM (libvirt) | Toetatud, CI-s testimata |
| macOS Apple Silicon | QEMU koos HVF-iga | Toetatud, CI-s testimata |
| Windows | Hyper-V | Planeeritud |

KVM VM-id kasutavad sillatud võrgundust ja saavad otse IP-d aadressidel `192.168.111.x`. macOS-is kasutab QEMU kasutajarežiimi võrgundust ja SSH käib edastatud localhosti portide kaudu.

## Seadistamine

1. Paigalda eeltingimused või järgi allolevaid käsitsi samme:

   ```bash
   rdc ops setup
   ```

   Käsitsi Linuxis: `sudo apt install libvirt-daemon-system virtinst qemu-utils xorriso docker.io`, seejärel `sudo systemctl enable --now libvirtd`. macOS-is: `brew install qemu cdrtools`.

2. Kontrolli neid. Käsk teatab iga eeltingimuse läbimisest või ebaõnnestumisest:

   ```bash
   rdc ops check
   ```

## Klastri loomine ja kasutamine

```bash
rdc ops up --basic                 # minimal cluster: bridge + 1 worker
rdc ops status                     # VM status
rdc ops ssh --vm-id 1              # shell on the bridge
rdc ops ssh --vm-id 1 -c hostname  # run one command
rdc ops down                       # destroy all VMs
```

Täielik `rdc ops up` loob silla (ID 1) ja kaks töölist (ID-d 11 ja 12). `--basic` loob ainult silla ja esimese töölise.

## Käsu `rdc ops up` valikud

| Valik | Mõju |
|---|---|
| `--basic` | Sild ja üks töölane |
| `--lite` | Jäta VM-ide loomine vahele, seadista ainult SSH-võtmed |
| `--force` | Loo olemasolevad VM-id uuesti |
| `--parallel` | Loo VM-id paralleelselt |
| `--skip-orchestration` | Ainult VM-id, ilma Rediacci teenusteta |
| `--backend <kvm\|qemu>` | Kirjuta tuvastatud taustaprogramm üle |
| `--os <name>` | OS-i tõmmis, vaikimisi `ubuntu-24.04` |
| `--debug` | Sõnaohtlik väljund |

## VM-i suurus

Sillal on 1 CPU, 1024 MB RAM ja 8 GB ketas. Töölistel on vaikimisi 2 CPU-d, 4096 MB ja 16 GB. Need muutujad kirjutavad töölise suuruse üle:

| Muutuja | Vaikimisi | Tähendus |
|---|---|---|
| `VM_CPU` | 2 | Protsessori tuumi töölise kohta |
| `VM_RAM` | 4096 | RAM MB-des töölise kohta |
| `VM_DSK` | 16 | Ketas GB-des töölise kohta |
| `VM_NET_BASE` | `192.168.111` | Võrgu eesliide (ainult KVM) |
| `RENET_DATA_DIR` | Peidetud kaust kodukataloogis | VM-ketaste ja seadistuse asukoht |

## Probleemide lahendamine

Lisa mis tahes käsule `--debug` sõnaohtliku väljundi jaoks.

- **KVM pole saadaval:** kontrolli, et `/dev/kvm` on olemas, luba püsivaras virtualiseerimine ja laadi `kvm_intel` või `kvm_amd` käsuga `modprobe`.
- **libvirtd ei tööta:** `sudo systemctl enable --now libvirtd`.
- **QEMU puudub macOS-is:** `brew install qemu cdrtools`.
- **VM-id ei käivitu:** kontrolli vaba ruumi kettal, millel asuvad VM-kettad (vaikimisi kodukataloogi ketas), käivita `rdc ops check`, seejärel `rdc ops down` ja `rdc ops up --force`.

## Seotud

- [Nõuded](/et/docs/requirements)
- [CLI ja serveriagent](/et/docs/cli-and-server-agent)
- [Kubernetese klastrid](/et/docs/kubernetes-clusters)
