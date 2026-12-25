---
title: "Poskusni virtualni stroji"
description: "Z rdc ops ustvarite lokalno gručo virtualnih strojev za razvoj in preizkušanje."
category: "Concepts"
tags:
  - operations
  - containers
subcategory: platform
order: 2
language: sl
sourceHash: "5b77a05c88b42191"
---

# Poskusni virtualni stroji

`rdc ops` na delovni postaji ustvari majhno gručo virtualnih strojev. Ne potrebuje ponudnika oblaka in uporablja isto infrastrukturo kot integracijski preizkusi v CI. Običajne uporabe so preizkušanje platforme v izoliranem okolju, odpravljanje napak v konfiguraciji repozitorijev in lokalno izvajanje preizkusov.

## Podpora platform

| Platforma | Zaledje | Stanje |
|---|---|---|
| Linux x86_64 | KVM (libvirt) | Preizkušeno v CI |
| macOS Intel | QEMU s HVF | Preizkušeno v CI |
| Linux ARM64 | KVM (libvirt) | Podprto, ni preizkušeno v CI |
| macOS Apple Silicon | QEMU s HVF | Podprto, ni preizkušeno v CI |
| Windows | Hyper-V | Načrtovano |

Virtualni stroji KVM uporabljajo mostično omrežje in dobijo neposredne naslove IP v `192.168.111.x`. V sistemu macOS QEMU uporablja omrežje v uporabniškem načinu, SSH pa poteka prek posredovanih vrat na localhost.

## Priprava

1. Namestite predpogoje ali sledite spodnjim ročnim korakom:

   ```bash
   rdc ops setup
   ```

   Ročno v sistemu Linux: `sudo apt install libvirt-daemon-system virtinst qemu-utils xorriso docker.io`, nato `sudo systemctl enable --now libvirtd`. V sistemu macOS: `brew install qemu cdrtools`.

2. Preverite jih. Ukaz za vsak predpogoj sporoči, ali je izpolnjen:

   ```bash
   rdc ops check
   ```

## Ustvarite in uporabite gručo

```bash
rdc ops up --basic                 # minimal cluster: bridge + 1 worker
rdc ops status                     # VM status
rdc ops ssh --vm-id 1              # shell on the bridge
rdc ops ssh --vm-id 1 -c hostname  # run one command
rdc ops down                       # destroy all VMs
```

Celoten `rdc ops up` ustvari most (ID 1) in dva delovna stroja (ID 11 in 12). `--basic` ustvari samo most in prvi delovni stroj.

## Možnosti za `rdc ops up`

| Možnost | Učinek |
|---|---|
| `--basic` | Most in en delovni stroj |
| `--lite` | Preskoči ustvarjanje virtualnih strojev, nastavi samo ključe SSH |
| `--force` | Znova ustvari obstoječe virtualne stroje |
| `--parallel` | Virtualne stroje ustvari vzporedno |
| `--skip-orchestration` | Samo virtualni stroji, brez storitev Rediacc |
| `--backend <kvm\|qemu>` | Preglasi zaznano zaledje |
| `--os <name>` | Slika OS, privzeto `ubuntu-24.04` |
| `--debug` | Podroben izpis |

## Velikost virtualnih strojev

Most ima 1 CPU, 1024 MB pomnilnika RAM in disk velikosti 8 GB. Delovni stroji imajo privzeto 2 CPU, 4096 MB in 16 GB. Velikost delovnih strojev preglasite s temi spremenljivkami:

| Spremenljivka | Privzeto | Pomen |
|---|---|---|
| `VM_CPU` | 2 | Jedra CPU na delovni stroj |
| `VM_RAM` | 4096 | RAM v MB na delovni stroj |
| `VM_DSK` | 16 | Disk v GB na delovni stroj |
| `VM_NET_BASE` | `192.168.111` | Predpona omrežja (samo KVM) |
| `RENET_DATA_DIR` | Skrita mapa v domačem imeniku | Mesto diskov in konfiguracije virtualnih strojev |

## Odpravljanje težav

Za podroben izpis kateremu koli ukazu dodajte `--debug`.

- **KVM ni na voljo:** preverite, ali obstaja `/dev/kvm`, v vdelani programski opremi omogočite virtualizacijo in z `modprobe` naložite `kvm_intel` ali `kvm_amd`.
- **libvirtd ne teče:** `sudo systemctl enable --now libvirtd`.
- **V macOS manjka QEMU:** `brew install qemu cdrtools`.
- **Virtualni stroji se ne zaženejo:** preverite prost prostor na disku, na katerem so diski virtualnih strojev (privzeto je to disk domačega imenika), zaženite `rdc ops check`, nato `rdc ops down` in `rdc ops up --force`.

## Povezane strani

- [Zahteve](/sl/docs/requirements)
- [CLI in agent na strežniku](/sl/docs/cli-and-server-agent)
- [Gruče Kubernetes](/sl/docs/kubernetes-clusters)
