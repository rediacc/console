---
title: "Eksperymentalne maszyny wirtualne"
description: "Utwórz lokalny klaster maszyn wirtualnych do programowania i testów za pomocą rdc ops."
category: "Concepts"
tags:
  - operations
  - containers
subcategory: platform
order: 2
language: pl
sourceHash: "5b77a05c88b42191"
---

# Eksperymentalne maszyny wirtualne

`rdc ops` tworzy mały klaster maszyn wirtualnych na stacji roboczej. Nie wymaga dostawcy chmury i korzysta z tej samej infrastruktury co testy integracyjne w CI. Typowe zastosowania to wypróbowanie platformy w izolacji, debugowanie konfiguracji repozytoriów i lokalne uruchamianie testów.

## Obsługiwane platformy

| Platforma | Backend | Stan |
|---|---|---|
| Linux x86_64 | KVM (libvirt) | Testowane w CI |
| macOS Intel | QEMU z HVF | Testowane w CI |
| Linux ARM64 | KVM (libvirt) | Obsługiwane, nietestowane w CI |
| macOS Apple Silicon | QEMU z HVF | Obsługiwane, nietestowane w CI |
| Windows | Hyper-V | Zaplanowane |

Maszyny KVM używają sieci mostkowanej i dostają bezpośrednie adresy IP z `192.168.111.x`. W systemie macOS QEMU używa sieci w trybie użytkownika, a SSH działa przez przekierowane porty localhost.

## Przygotowanie

1. Zainstaluj wymagane składniki albo wykonaj poniższe kroki ręcznie:

   ```bash
   rdc ops setup
   ```

   Ręcznie, w systemie Linux: `sudo apt install libvirt-daemon-system virtinst qemu-utils xorriso docker.io`, a potem `sudo systemctl enable --now libvirtd`. W systemie macOS: `brew install qemu cdrtools`.

2. Sprawdź je. Polecenie zgłasza dla każdego składnika, czy przeszedł, czy nie:

   ```bash
   rdc ops check
   ```

## Utwórz klaster i korzystaj z niego

```bash
rdc ops up --basic                 # minimal cluster: bridge + 1 worker
rdc ops status                     # VM status
rdc ops ssh --vm-id 1              # shell on the bridge
rdc ops ssh --vm-id 1 -c hostname  # run one command
rdc ops down                       # destroy all VMs
```

Pełne `rdc ops up` tworzy mostek (ID 1) i dwa workery (ID 11 i 12). `--basic` tworzy tylko mostek i pierwszy worker.

## Opcje `rdc ops up`

| Opcja | Działanie |
|---|---|
| `--basic` | Mostek i jeden worker |
| `--lite` | Pomija tworzenie maszyn, ustawia tylko klucze SSH |
| `--force` | Tworzy istniejące maszyny od nowa |
| `--parallel` | Tworzy maszyny równolegle |
| `--skip-orchestration` | Same maszyny, bez usług Rediacc |
| `--backend <kvm\|qemu>` | Zmienia wykryty backend |
| `--os <name>` | Obraz systemu, domyślnie `ubuntu-24.04` |
| `--debug` | Szczegółowe wyjście |

## Rozmiar maszyn wirtualnych

Mostek ma 1 CPU, 1024 MB RAM i dysk 8 GB. Workery mają domyślnie 2 CPU, 4096 MB i 16 GB. Te zmienne zmieniają rozmiar workerów:

| Zmienna | Wartość domyślna | Znaczenie |
|---|---|---|
| `VM_CPU` | 2 | Rdzenie CPU na workera |
| `VM_RAM` | 4096 | RAM w MB na workera |
| `VM_DSK` | 16 | Dysk w GB na workera |
| `VM_NET_BASE` | `192.168.111` | Prefiks sieci (tylko KVM) |
| `RENET_DATA_DIR` | Ukryty folder w katalogu domowym | Położenie dysków i konfiguracji maszyn |

## Rozwiązywanie problemów

Aby zobaczyć szczegółowe wyjście, dodaj `--debug` do dowolnego polecenia.

- **KVM niedostępny:** sprawdź, czy istnieje `/dev/kvm`, włącz wirtualizację w firmware i załaduj `kvm_intel` lub `kvm_amd` poleceniem `modprobe`.
- **libvirtd nie działa:** `sudo systemctl enable --now libvirtd`.
- **Brak QEMU w systemie macOS:** `brew install qemu cdrtools`.
- **Maszyny wirtualne nie startują:** sprawdź wolne miejsce na dysku, na którym leżą dyski maszyn wirtualnych (domyślnie jest to dysk z katalogiem domowym), uruchom `rdc ops check`, a potem `rdc ops down` i `rdc ops up --force`.

## Powiązane

- [Wymagania](/pl/docs/requirements)
- [CLI i agent na serwerze](/pl/docs/cli-and-server-agent)
- [Klastry Kubernetes](/pl/docs/kubernetes-clusters)
