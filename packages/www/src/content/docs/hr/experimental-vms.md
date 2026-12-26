---
title: "Eksperimentalni virtualni strojevi"
description: "Stvorite lokalni klaster virtualnih strojeva za razvoj i testiranje pomoću rdc ops."
category: "Concepts"
tags:
  - operations
  - containers
subcategory: platform
order: 2
language: hr
sourceHash: "5b77a05c88b42191"
---

# Eksperimentalni virtualni strojevi

`rdc ops` stvara mali klaster virtualnih strojeva na radnoj stanici. Ne treba mu pružatelj usluga u oblaku i koristi istu infrastrukturu kao integracijski testovi u CI-ju. Uobičajene su namjene isprobavanje platforme u izolaciji, otklanjanje pogrešaka u konfiguraciji repozitorija i lokalno pokretanje testova.

## Podržane platforme

| Platforma | Pozadinski sustav | Status |
|---|---|---|
| Linux x86_64 | KVM (libvirt) | Testirano u CI-ju |
| macOS Intel | QEMU s HVF-om | Testirano u CI-ju |
| Linux ARM64 | KVM (libvirt) | Podržano, nije testirano u CI-ju |
| macOS Apple Silicon | QEMU s HVF-om | Podržano, nije testirano u CI-ju |
| Windows | Hyper-V | Planirano |

KVM virtualni strojevi koriste premošteno umrežavanje i dobivaju izravne IP adrese u `192.168.111.x`. Na macOS-u QEMU koristi umrežavanje u korisničkom načinu, a SSH ide preko proslijeđenih portova na localhostu.

## Postavljanje

1. Instalirajte preduvjete ili slijedite ručne korake u nastavku:

   ```bash
   rdc ops setup
   ```

   Ručno, na sustavu Linux: `sudo apt install libvirt-daemon-system virtinst qemu-utils xorriso docker.io`, zatim `sudo systemctl enable --now libvirtd`. Na sustavu macOS: `brew install qemu cdrtools`.

2. Provjerite ih. Naredba za svaki preduvjet javlja je li ispunjen:

   ```bash
   rdc ops check
   ```

## Stvaranje i korištenje klastera

```bash
rdc ops up --basic                 # minimal cluster: bridge + 1 worker
rdc ops status                     # VM status
rdc ops ssh --vm-id 1              # shell on the bridge
rdc ops ssh --vm-id 1 -c hostname  # run one command
rdc ops down                       # destroy all VMs
```

Potpuni `rdc ops up` stvara mostni stroj (bridge, ID 1) i dva radna čvora (ID 11 i 12). `--basic` stvara samo mostni stroj i prvi radni čvor.

## Opcije za `rdc ops up`

| Opcija | Učinak |
|---|---|
| `--basic` | Mostni stroj i jedan radni čvor |
| `--lite` | Preskače stvaranje virtualnih strojeva i postavlja samo SSH ključeve |
| `--force` | Ponovno stvara postojeće virtualne strojeve |
| `--parallel` | Stvara virtualne strojeve paralelno |
| `--skip-orchestration` | Samo virtualni strojevi, bez usluga sustava Rediacc |
| `--backend <kvm\|qemu>` | Zamjenjuje otkriveni pozadinski sustav |
| `--os <name>` | Slika operacijskog sustava, zadano `ubuntu-24.04` |
| `--debug` | Opširan ispis |

## Veličina virtualnih strojeva

Mostni stroj ima 1 CPU, 1024 MB RAM-a i disk od 8 GB. Radni čvorovi zadano imaju 2 CPU-a, 4096 MB i 16 GB. Ove varijable mijenjaju veličinu radnih čvorova:

| Varijabla | Zadano | Značenje |
|---|---|---|
| `VM_CPU` | 2 | CPU jezgre po radnom čvoru |
| `VM_RAM` | 4096 | RAM u MB po radnom čvoru |
| `VM_DSK` | 16 | Disk u GB po radnom čvoru |
| `VM_NET_BASE` | `192.168.111` | Mrežni prefiks (samo KVM) |
| `RENET_DATA_DIR` | Skrivena mapa u početnom direktoriju | Lokacija diskova virtualnih strojeva i konfiguracije |

## Rješavanje problema

Za opširan ispis dodajte `--debug` bilo kojoj naredbi.

- **KVM nije dostupan:** provjerite postoji li `/dev/kvm`, uključite virtualizaciju u firmveru i učitajte `kvm_intel` ili `kvm_amd` naredbom `modprobe`.
- **libvirtd ne radi:** `sudo systemctl enable --now libvirtd`.
- **Na macOS-u nedostaje QEMU:** `brew install qemu cdrtools`.
- **Virtualni strojevi ne pokreću se:** provjerite slobodan prostor na disku na kojem su diskovi virtualnih strojeva (prema zadanim postavkama to je disk početnog direktorija), pokrenite `rdc ops check`, zatim `rdc ops down` i `rdc ops up --force`.

## Povezano

- [Zahtjevi](/hr/docs/requirements)
- [CLI i agent na poslužitelju](/hr/docs/cli-and-server-agent)
- [Kubernetes klasteri](/hr/docs/kubernetes-clusters)
