---
title: "VM expérimentales"
description: "Créez un cluster de VM local pour le développement et les tests avec rdc ops."
category: "Concepts"
tags:
  - operations
  - containers
subcategory: platform
order: 2
language: fr
sourceHash: "5b77a05c88b42191"
sourceCommit: "c2b666acb2624f552dd9dc3e32771ae87f056860"
---

# VM expérimentales

`rdc ops` crée un petit cluster de machines virtuelles sur un poste de travail. Il n'a besoin d'aucun fournisseur cloud et utilise la même infrastructure que les tests d'intégration en CI. Les usages typiques sont l'essai de la plateforme en isolation, le débogage de la configuration d'un dépôt et l'exécution de tests en local.

## Plateformes prises en charge

| Plateforme | Backend | État |
|---|---|---|
| Linux x86_64 | KVM (libvirt) | Testé en CI |
| macOS Intel | QEMU avec HVF | Testé en CI |
| Linux ARM64 | KVM (libvirt) | Pris en charge, non testé en CI |
| macOS Apple Silicon | QEMU avec HVF | Pris en charge, non testé en CI |
| Windows | Hyper-V | Prévu |

Les VM KVM utilisent un réseau ponté et obtiennent des IP directes en `192.168.111.x`. Sous macOS, QEMU utilise le réseau en mode utilisateur, et SSH passe par des ports localhost redirigés.

## Mise en place

1. Installez les prérequis, ou suivez les étapes manuelles ci-dessous :

   ```bash
   rdc ops setup
   ```

   Manuellement, sous Linux : `sudo apt install libvirt-daemon-system virtinst qemu-utils xorriso docker.io`, puis `sudo systemctl enable --now libvirtd`. Sous macOS : `brew install qemu cdrtools`.

2. Vérifiez-les. La commande indique la réussite ou l'échec pour chaque prérequis :

   ```bash
   rdc ops check
   ```

## Créer et utiliser un cluster

```bash
rdc ops up --basic                 # minimal cluster: bridge + 1 worker
rdc ops status                     # VM status
rdc ops ssh --vm-id 1              # shell on the bridge
rdc ops ssh --vm-id 1 -c hostname  # run one command
rdc ops down                       # destroy all VMs
```

Un `rdc ops up` complet crée le pont (ID 1) et deux workers (ID 11 et 12). `--basic` ne crée que le pont et le premier worker.

## Options de `rdc ops up`

| Option | Effet |
|---|---|
| `--basic` | Le pont et un worker |
| `--lite` | Sauter le provisionnement des VM, configurer seulement les clés SSH |
| `--force` | Recréer les VM existantes |
| `--parallel` | Provisionner les VM en parallèle |
| `--skip-orchestration` | Les VM seulement, sans les services Rediacc |
| `--backend <kvm\|qemu>` | Remplacer le backend détecté |
| `--os <name>` | Image du système, `ubuntu-24.04` par défaut |
| `--debug` | Sortie détaillée |

## Taille des VM

Le pont a 1 CPU, 1024 Mo de RAM et un disque de 8 Go. Les workers ont par défaut 2 CPU, 4096 Mo et 16 Go. Ces variables remplacent la taille des workers :

| Variable | Par défaut | Signification |
|---|---|---|
| `VM_CPU` | 2 | Cœurs de CPU par worker |
| `VM_RAM` | 4096 | RAM en Mo par worker |
| `VM_DSK` | 16 | Disque en Go par worker |
| `VM_NET_BASE` | `192.168.111` | Préfixe réseau (KVM seulement) |
| `RENET_DATA_DIR` | Un dossier caché dans le répertoire personnel | Emplacement des disques et de la configuration des VM |

## Dépannage

Ajoutez `--debug` à n'importe quelle commande pour une sortie détaillée.

- **KVM indisponible :** vérifiez que `/dev/kvm` existe, activez la virtualisation dans le firmware et chargez `kvm_intel` ou `kvm_amd` avec `modprobe`.
- **libvirtd ne tourne pas :** `sudo systemctl enable --now libvirtd`.
- **QEMU absent sous macOS :** `brew install qemu cdrtools`.
- **Les VM ne démarrent pas :** vérifiez l'espace libre sur le disque qui contient les disques des VM (par défaut, le disque du répertoire personnel), exécutez `rdc ops check`, puis `rdc ops down` et `rdc ops up --force`.

## Voir aussi

- [Prérequis](/fr/docs/requirements)
- [La CLI et l'agent serveur](/fr/docs/cli-and-server-agent)
- [Clusters Kubernetes](/fr/docs/kubernetes-clusters)
