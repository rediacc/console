---
title: "VM sperimentali"
description: "Crea un cluster locale di VM per sviluppo e test con rdc ops."
category: "Concepts"
tags:
  - operations
  - containers
subcategory: platform
order: 2
language: it
sourceHash: "5b77a05c88b42191"
sourceCommit: "c2b666acb2624f552dd9dc3e32771ae87f056860"
---

# VM sperimentali

`rdc ops` crea su una workstation un piccolo cluster di macchine virtuali. Non richiede alcun provider cloud e usa la stessa infrastruttura dei test di integrazione in CI. Gli usi tipici sono provare la piattaforma in isolamento, fare il debug della configurazione dei repository ed eseguire test in locale.

## Piattaforme supportate

| Piattaforma | Backend | Stato |
|---|---|---|
| Linux x86_64 | KVM (libvirt) | Testata in CI |
| macOS Intel | QEMU con HVF | Testata in CI |
| Linux ARM64 | KVM (libvirt) | Supportata, non testata in CI |
| macOS Apple Silicon | QEMU con HVF | Supportata, non testata in CI |
| Windows | Hyper-V | Pianificata |

Le VM KVM usano una rete in bridge e ottengono IP diretti su `192.168.111.x`. Su macOS, QEMU usa la rete in modalità utente e SSH passa attraverso porte localhost inoltrate.

## Configurazione

1. Installa i prerequisiti, oppure segui i passaggi manuali qui sotto:

   ```bash
   rdc ops setup
   ```

   A mano, su Linux: `sudo apt install libvirt-daemon-system virtinst qemu-utils xorriso docker.io`, poi `sudo systemctl enable --now libvirtd`. Su macOS: `brew install qemu cdrtools`.

2. Verificali. Il comando riporta esito positivo o negativo per ogni prerequisito:

   ```bash
   rdc ops check
   ```

## Creare e usare un cluster

```bash
rdc ops up --basic                 # minimal cluster: bridge + 1 worker
rdc ops status                     # VM status
rdc ops ssh --vm-id 1              # shell on the bridge
rdc ops ssh --vm-id 1 -c hostname  # run one command
rdc ops down                       # destroy all VMs
```

Un `rdc ops up` completo crea il bridge (ID 1) e due worker (ID 11 e 12). `--basic` crea solo il bridge e il primo worker.

## Opzioni di `rdc ops up`

| Opzione | Effetto |
|---|---|
| `--basic` | Bridge e un worker |
| `--lite` | Salta il provisioning delle VM, configura solo le chiavi SSH |
| `--force` | Ricrea le VM esistenti |
| `--parallel` | Esegue il provisioning delle VM in parallelo |
| `--skip-orchestration` | Solo VM, senza i servizi Rediacc |
| `--backend <kvm\|qemu>` | Sostituisce il backend rilevato |
| `--os <name>` | Immagine del sistema operativo, predefinita `ubuntu-24.04` |
| `--debug` | Output dettagliato |

## Dimensioni delle VM

Il bridge ha 1 CPU, 1024 MB di RAM e un disco da 8 GB. Per impostazione predefinita i worker hanno 2 CPU, 4096 MB e 16 GB. Queste variabili sostituiscono le dimensioni del worker:

| Variabile | Predefinito | Significato |
|---|---|---|
| `VM_CPU` | 2 | Core CPU per worker |
| `VM_RAM` | 4096 | RAM in MB per worker |
| `VM_DSK` | 16 | Disco in GB per worker |
| `VM_NET_BASE` | `192.168.111` | Prefisso di rete (solo KVM) |
| `RENET_DATA_DIR` | Una cartella nascosta nella directory home | Posizione dei dischi e della configurazione delle VM |

## Risoluzione dei problemi

Aggiungi `--debug` a qualsiasi comando per un output dettagliato.

- **KVM non disponibile:** verifica che `/dev/kvm` esista, abilita la virtualizzazione nel firmware e carica `kvm_intel` o `kvm_amd` con `modprobe`.
- **libvirtd non in esecuzione:** `sudo systemctl enable --now libvirtd`.
- **QEMU mancante su macOS:** `brew install qemu cdrtools`.
- **Le VM non si avviano:** controlla lo spazio libero sul disco che contiene i dischi delle VM (per impostazione predefinita il disco della directory home), esegui `rdc ops check`, poi `rdc ops down` e `rdc ops up --force`.

## Correlati

- [Requisiti](/it/docs/requirements)
- [La CLI e l'agente server](/it/docs/cli-and-server-agent)
- [Cluster Kubernetes](/it/docs/kubernetes-clusters)
