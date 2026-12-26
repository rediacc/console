---
title: "Mașini virtuale experimentale"
description: "Creați un cluster local de mașini virtuale pentru dezvoltare și testare cu rdc ops."
category: "Concepts"
tags:
  - operations
  - containers
subcategory: platform
order: 2
language: ro
sourceHash: "5b77a05c88b42191"
---

# Mașini virtuale experimentale

`rdc ops` creează un mic cluster de mașini virtuale pe o stație de lucru. Nu are nevoie de un furnizor cloud și folosește aceeași infrastructură ca testele de integrare din CI. Utilizările obișnuite sunt încercarea platformei în izolare, depanarea configurației depozitelor și rularea locală a testelor.

## Platforme acceptate

| Platformă | Backend | Stare |
|---|---|---|
| Linux x86_64 | KVM (libvirt) | Testată în CI |
| macOS Intel | QEMU cu HVF | Testată în CI |
| Linux ARM64 | KVM (libvirt) | Acceptată, netestată în CI |
| macOS Apple Silicon | QEMU cu HVF | Acceptată, netestată în CI |
| Windows | Hyper-V | Planificată |

Mașinile virtuale KVM folosesc rețea în punte și primesc IP-uri directe în `192.168.111.x`. Pe macOS, QEMU folosește rețea în mod utilizator, iar SSH trece prin porturi localhost redirecționate.

## Configurare

1. Instalați cerințele preliminare sau urmați pașii manuali de mai jos:

   ```bash
   rdc ops setup
   ```

   Manual, pe Linux: `sudo apt install libvirt-daemon-system virtinst qemu-utils xorriso docker.io`, apoi `sudo systemctl enable --now libvirtd`. Pe macOS: `brew install qemu cdrtools`.

2. Verificați-le. Comanda raportează reușită sau eșec pentru fiecare cerință:

   ```bash
   rdc ops check
   ```

## Crearea și folosirea unui cluster

```bash
rdc ops up --basic                 # minimal cluster: bridge + 1 worker
rdc ops status                     # VM status
rdc ops ssh --vm-id 1              # shell on the bridge
rdc ops ssh --vm-id 1 -c hostname  # run one command
rdc ops down                       # destroy all VMs
```

Un `rdc ops up` complet creează bridge-ul (ID 1) și două noduri worker (ID-urile 11 și 12). `--basic` creează numai bridge-ul și primul worker.

## Opțiuni pentru `rdc ops up`

| Opțiune | Efect |
|---|---|
| `--basic` | Bridge și un worker |
| `--lite` | Sare peste provizionarea mașinilor virtuale și configurează numai cheile SSH |
| `--force` | Recreează mașinile virtuale existente |
| `--parallel` | Provizionează mașinile virtuale în paralel |
| `--skip-orchestration` | Numai mașini virtuale, fără serviciile Rediacc |
| `--backend <kvm\|qemu>` | Înlocuiește backendul detectat |
| `--os <name>` | Imaginea sistemului de operare, implicit `ubuntu-24.04` |
| `--debug` | Ieșire detaliată |

## Dimensiunea mașinilor virtuale

Bridge-ul are 1 CPU, 1024 MB de RAM și un disc de 8 GB. Nodurile worker au implicit 2 CPU-uri, 4096 MB și 16 GB. Aceste variabile modifică dimensiunea unui worker:

| Variabilă | Implicit | Semnificație |
|---|---|---|
| `VM_CPU` | 2 | Nuclee CPU pe worker |
| `VM_RAM` | 4096 | RAM în MB pe worker |
| `VM_DSK` | 16 | Disc în GB pe worker |
| `VM_NET_BASE` | `192.168.111` | Prefixul rețelei (numai KVM) |
| `RENET_DATA_DIR` | Un folder ascuns din directorul personal | Locația discurilor și a configurației mașinilor virtuale |

## Depanare

Adăugați `--debug` la orice comandă pentru ieșire detaliată.

- **KVM indisponibil:** verificați că există `/dev/kvm`, activați virtualizarea în firmware și încărcați `kvm_intel` sau `kvm_amd` cu `modprobe`.
- **libvirtd nu rulează:** `sudo systemctl enable --now libvirtd`.
- **QEMU lipsește pe macOS:** `brew install qemu cdrtools`.
- **Mașinile virtuale nu pornesc:** verificați spațiul liber de pe discul care conține discurile mașinilor virtuale (în mod implicit, discul directorului personal), rulați `rdc ops check`, apoi `rdc ops down` și `rdc ops up --force`.

## Pagini conexe

- [Cerințe](/ro/docs/requirements)
- [CLI și agentul de pe server](/ro/docs/cli-and-server-agent)
- [Clustere Kubernetes](/ro/docs/kubernetes-clusters)
