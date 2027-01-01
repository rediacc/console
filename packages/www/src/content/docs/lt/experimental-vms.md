---
title: "Eksperimentinės virtualiosios mašinos"
description: "Sukurkite vietinį virtualiųjų mašinų klasterį kūrimui ir testavimui su rdc ops."
category: "Concepts"
tags:
  - operations
  - containers
subcategory: platform
order: 2
language: lt
sourceHash: "5b77a05c88b42191"
---

# Eksperimentinės virtualiosios mašinos

`rdc ops` darbo kompiuteryje sukuria nedidelį virtualiųjų mašinų klasterį. Jam nereikia debesijos teikėjo, ir jis naudoja tą pačią infrastruktūrą kaip integraciniai testai CI aplinkoje. Įprasti naudojimo atvejai: atskirai išbandyti platformą, derinti saugyklos konfigūraciją ir vietoje vykdyti testus.

## Palaikomos platformos

| Platforma | Posistemė | Būsena |
|---|---|---|
| Linux x86_64 | KVM (libvirt) | Tikrinama CI |
| macOS Intel | QEMU su HVF | Tikrinama CI |
| Linux ARM64 | KVM (libvirt) | Palaikoma, CI netikrinama |
| macOS Apple Silicon | QEMU su HVF | Palaikoma, CI netikrinama |
| Windows | Hyper-V | Suplanuota |

KVM virtualiosios mašinos naudoja tiltinį tinklą ir gauna tiesioginius IP adresus `192.168.111.x`. macOS sistemoje QEMU naudoja naudotojo režimo tinklą, o SSH jungiasi per persiunčiamus localhost prievadus.

## Sąranka

1. Įdiekite reikiamas priemones arba atlikite toliau nurodytus veiksmus rankomis:

   ```bash
   rdc ops setup
   ```

   Rankomis Linux sistemoje: `sudo apt install libvirt-daemon-system virtinst qemu-utils xorriso docker.io`, tada `sudo systemctl enable --now libvirtd`. macOS sistemoje: `brew install qemu cdrtools`.

2. Patikrinkite jas. Komanda nurodo, ar kiekviena priemonė tinkama, ar ne:

   ```bash
   rdc ops check
   ```

## Klasterio kūrimas ir naudojimas

```bash
rdc ops up --basic                 # minimal cluster: bridge + 1 worker
rdc ops status                     # VM status
rdc ops ssh --vm-id 1              # shell on the bridge
rdc ops ssh --vm-id 1 -c hostname  # run one command
rdc ops down                       # destroy all VMs
```

`rdc ops up` be parinkčių sukuria tiltą (bridge, ID 1) ir du darbinius mazgus (ID 11 ir 12). `--basic` sukuria tik tiltą ir pirmąjį darbinį mazgą.

## `rdc ops up` parinktys

| Parinktis | Poveikis |
|---|---|
| `--basic` | Tiltas ir vienas darbinis mazgas |
| `--lite` | Nekurti virtualiųjų mašinų, tik nustatyti SSH raktus |
| `--force` | Iš naujo sukurti esamas virtualiąsias mašinas |
| `--parallel` | Kurti virtualiąsias mašinas lygiagrečiai |
| `--skip-orchestration` | Tik virtualiosios mašinos, be Rediacc paslaugų |
| `--backend <kvm\|qemu>` | Pakeisti aptiktą posistemę |
| `--os <name>` | OS atvaizdas, numatytasis `ubuntu-24.04` |
| `--debug` | Išsami išvestis |

## Virtualiosios mašinos dydis

Tiltas turi 1 CPU, 1024 MB RAM ir 8 GB diską. Darbiniams mazgams pagal numatytuosius nustatymus skiriami 2 CPU, 4096 MB ir 16 GB. Šie kintamieji pakeičia darbinio mazgo dydį:

| Kintamasis | Numatytoji reikšmė | Reikšmė |
|---|---|---|
| `VM_CPU` | 2 | CPU branduoliai darbiniam mazgui |
| `VM_RAM` | 4096 | RAM (MB) darbiniam mazgui |
| `VM_DSK` | 16 | Diskas (GB) darbiniam mazgui |
| `VM_NET_BASE` | `192.168.111` | Tinklo prefiksas (tik KVM) |
| `RENET_DATA_DIR` | Paslėptas aplankas namų kataloge | Virtualiųjų mašinų diskų ir konfigūracijos vieta |

## Trikčių šalinimas

Prie bet kurios komandos pridėkite `--debug`, kad matytumėte išsamią išvestį.

- **KVM neprieinama:** patikrinkite, ar yra `/dev/kvm`, įjunkite virtualizaciją aparatinės įrangos nustatymuose ir komanda `modprobe` įkelkite `kvm_intel` arba `kvm_amd`.
- **libvirtd neveikia:** `sudo systemctl enable --now libvirtd`.
- **macOS sistemoje nėra QEMU:** `brew install qemu cdrtools`.
- **Virtualiosios mašinos nepasileidžia:** patikrinkite laisvą vietą diske, kuriame laikomi virtualiųjų mašinų diskai (pagal numatytuosius nustatymus tai namų katalogo diskas), įvykdykite `rdc ops check`, tada `rdc ops down` ir `rdc ops up --force`.

## Susiję puslapiai

- [Reikalavimai](/lt/docs/requirements)
- [CLI ir serverio agentas](/lt/docs/cli-and-server-agent)
- [Kubernetes klasteriai](/lt/docs/kubernetes-clusters)
