---
title: "Experimental VMs"
description: "Create a local VM cluster for development and testing with rdc ops."
category: "Concepts"
tags:
  - operations
  - containers
subcategory: platform
order: 2
language: en
---

# Experimental VMs

`rdc ops` creates a small cluster of virtual machines on a workstation. It needs no cloud provider and uses the same infrastructure as the integration tests in CI. Typical uses are trying the platform in isolation, debugging repository configuration and running tests locally.

## Platform support

| Platform | Backend | Status |
|---|---|---|
| Linux x86_64 | KVM (libvirt) | Tested in CI |
| macOS Intel | QEMU with HVF | Tested in CI |
| Linux ARM64 | KVM (libvirt) | Supported, not CI-tested |
| macOS Apple Silicon | QEMU with HVF | Supported, not CI-tested |
| Windows | Hyper-V | Planned |

KVM VMs use bridged networking and get direct IPs on `192.168.111.x`. On macOS, QEMU uses user-mode networking, and SSH goes through forwarded localhost ports.

## Set up

1. Install the prerequisites, or follow the manual steps below:

   ```bash
   rdc ops setup
   ```

   Manually, on Linux: `sudo apt install libvirt-daemon-system virtinst qemu-utils xorriso docker.io`, then `sudo systemctl enable --now libvirtd`. On macOS: `brew install qemu cdrtools`.

2. Verify them. The command reports pass or fail for each prerequisite:

   ```bash
   rdc ops check
   ```

## Create and use a cluster

```bash
rdc ops up --basic                 # minimal cluster: bridge + 1 worker
rdc ops status                     # VM status
rdc ops ssh --vm-id 1              # shell on the bridge
rdc ops ssh --vm-id 1 -c hostname  # run one command
rdc ops down                       # destroy all VMs
```

A full `rdc ops up` creates the bridge (ID 1) and two workers (IDs 11 and 12). `--basic` creates the bridge and the first worker only.

## Options for `rdc ops up`

| Option | Effect |
|---|---|
| `--basic` | Bridge and one worker |
| `--lite` | Skip VM provisioning, set up SSH keys only |
| `--force` | Recreate existing VMs |
| `--parallel` | Provision VMs in parallel |
| `--skip-orchestration` | VMs only, without Rediacc services |
| `--backend <kvm\|qemu>` | Override the detected backend |
| `--os <name>` | OS image, default `ubuntu-24.04` |
| `--debug` | Verbose output |

## VM size

The bridge has 1 CPU, 1024 MB RAM and an 8 GB disk. Workers default to 2 CPUs, 4096 MB and 16 GB. These variables override the worker size:

| Variable | Default | Meaning |
|---|---|---|
| `VM_CPU` | 2 | CPU cores per worker |
| `VM_RAM` | 4096 | RAM in MB per worker |
| `VM_DSK` | 16 | Disk in GB per worker |
| `VM_NET_BASE` | `192.168.111` | Network prefix (KVM only) |
| `RENET_DATA_DIR` | A hidden folder in the home directory | Location of VM disks and configuration |

## Troubleshooting

Add `--debug` to any command for verbose output.

- **KVM unavailable:** check that `/dev/kvm` exists, enable virtualization in the firmware, and load `kvm_intel` or `kvm_amd` with `modprobe`.
- **libvirtd not running:** `sudo systemctl enable --now libvirtd`.
- **QEMU missing on macOS:** `brew install qemu cdrtools`.
- **VMs will not start:** check free space on the disk that holds the VM disks (by default the disk of the home directory), run `rdc ops check`, then `rdc ops down` and `rdc ops up --force`.

## Related

- [Requirements](/en/docs/requirements)
- [The CLI and the server agent](/en/docs/cli-and-server-agent)
- [Kubernetes clusters](/en/docs/kubernetes-clusters)
