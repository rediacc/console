---
title: "Experimentelle VMs"
description: "Mit rdc ops einen lokalen VM-Cluster für Entwicklung und Tests anlegen."
category: "Concepts"
tags:
  - operations
  - containers
subcategory: platform
order: 2
language: de
sourceHash: "5b77a05c88b42191"
sourceCommit: "c2b666acb2624f552dd9dc3e32771ae87f056860"
---

# Experimentelle VMs

`rdc ops` legt auf einer Workstation einen kleinen Cluster aus virtuellen Maschinen an. Es braucht keinen Cloud-Anbieter und nutzt dieselbe Infrastruktur wie die Integrationstests in der CI. Typische Einsatzzwecke sind, die Plattform isoliert auszuprobieren, die Repository-Konfiguration zu debuggen und Tests lokal auszuführen.

## Plattformunterstützung

| Plattform | Backend | Status |
|---|---|---|
| Linux x86_64 | KVM (libvirt) | In der CI getestet |
| macOS Intel | QEMU mit HVF | In der CI getestet |
| Linux ARM64 | KVM (libvirt) | Unterstützt, nicht in der CI getestet |
| macOS Apple Silicon | QEMU mit HVF | Unterstützt, nicht in der CI getestet |
| Windows | Hyper-V | Geplant |

KVM-VMs nutzen Bridged Networking und erhalten direkte IPs auf `192.168.111.x`. Unter macOS nutzt QEMU User-Mode-Networking, und SSH läuft über weitergeleitete localhost-Ports.

## Einrichten

1. Installieren Sie die Voraussetzungen oder folgen Sie den manuellen Schritten unten:

   ```bash
   rdc ops setup
   ```

   Manuell unter Linux: `sudo apt install libvirt-daemon-system virtinst qemu-utils xorriso docker.io`, dann `sudo systemctl enable --now libvirtd`. Unter macOS: `brew install qemu cdrtools`.

2. Prüfen Sie sie. Der Befehl meldet für jede Voraussetzung bestanden oder fehlgeschlagen:

   ```bash
   rdc ops check
   ```

## Einen Cluster anlegen und nutzen

```bash
rdc ops up --basic                 # minimal cluster: bridge + 1 worker
rdc ops status                     # VM status
rdc ops ssh --vm-id 1              # shell on the bridge
rdc ops ssh --vm-id 1 -c hostname  # run one command
rdc ops down                       # destroy all VMs
```

Ein vollständiges `rdc ops up` legt die Bridge (ID 1) und zwei Worker (IDs 11 und 12) an. `--basic` legt nur die Bridge und den ersten Worker an.

## Optionen für `rdc ops up`

| Option | Wirkung |
|---|---|
| `--basic` | Bridge und ein Worker |
| `--lite` | VM-Bereitstellung überspringen, nur SSH-Schlüssel einrichten |
| `--force` | Vorhandene VMs neu anlegen |
| `--parallel` | VMs parallel bereitstellen |
| `--skip-orchestration` | Nur VMs, ohne Rediacc-Dienste |
| `--backend <kvm\|qemu>` | Das erkannte Backend überschreiben |
| `--os <name>` | OS-Image, Standard `ubuntu-24.04` |
| `--debug` | Ausführliche Ausgabe |

## VM-Größe

Die Bridge hat 1 CPU, 1024 MB RAM und eine 8-GB-Platte. Worker haben standardmäßig 2 CPUs, 4096 MB und 16 GB. Diese Variablen überschreiben die Worker-Größe:

| Variable | Standard | Bedeutung |
|---|---|---|
| `VM_CPU` | 2 | CPU-Kerne pro Worker |
| `VM_RAM` | 4096 | RAM in MB pro Worker |
| `VM_DSK` | 16 | Platte in GB pro Worker |
| `VM_NET_BASE` | `192.168.111` | Netzwerkpräfix (nur KVM) |
| `RENET_DATA_DIR` | Ein versteckter Ordner im Home-Verzeichnis | Ort der VM-Platten und der Konfiguration |

## Fehlerbehebung

Fügen Sie jedem Befehl `--debug` für eine ausführliche Ausgabe hinzu.

- **KVM nicht verfügbar:** Prüfen Sie, ob `/dev/kvm` existiert, aktivieren Sie die Virtualisierung in der Firmware und laden Sie `kvm_intel` oder `kvm_amd` mit `modprobe`.
- **libvirtd läuft nicht:** `sudo systemctl enable --now libvirtd`.
- **QEMU fehlt unter macOS:** `brew install qemu cdrtools`.
- **VMs starten nicht:** Prüfen Sie den freien Platz auf der Festplatte, auf der die VM-Platten liegen (standardmäßig die Festplatte des Home-Verzeichnisses), führen Sie `rdc ops check` aus, dann `rdc ops down` und `rdc ops up --force`.

## Verwandte Themen

- [Anforderungen](/de/docs/requirements)
- [Die CLI und der Server-Agent](/de/docs/cli-and-server-agent)
- [Kubernetes-Cluster](/de/docs/kubernetes-clusters)
