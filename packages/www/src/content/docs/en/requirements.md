---
title: Requirements
description: Supported workstation and server platforms for running Rediacc.
category: Guides
tags:
  - getting-started
subcategory: setup
order: 0
language: en
---

# Requirements

Two machines are involved: a workstation that runs the `rdc` CLI and one or more servers that host repositories. The workstation drives the servers over SSH, so the requirements on each side differ.

## Workstation

| Platform | Minimum |
|----------|---------|
| macOS | 12 (Monterey), Intel or Apple Silicon |
| Linux x86_64 | glibc 2.31 or later (Ubuntu 20.04, Debian 11, Fedora 34 or newer) |
| Windows | 10, through the PowerShell installer |

The workstation also needs an SSH key pair and network access to each server's SSH port (22 by default). Alpine 3.19+ and Arch Linux can install the CLI as well, but not as servers. See [Installation](/en/docs/installation).

## Server

The server runs `renet` as root. It manages encrypted disk images and one isolated Docker daemon per repository. For the choice between the two binaries, see [rdc vs renet](/en/docs/rdc-vs-renet).

### Supported operating systems

Five distributions are tested on every pull request and are the only ones supported. All run on `x86_64`.

| OS | Version | Kernel | Mandatory access control |
|----|---------|--------|--------------------------|
| Ubuntu | 24.04 LTS (recommended) | 6.8 | AppArmor |
| Debian | 13 | 6.12 | AppArmor available |
| Fedora | 43 | 6.12 | SELinux enforcing |
| openSUSE Leap | 16.0 | 6.4+ | AppArmor |
| Oracle Linux | 10, with UEK | UEK | SELinux enforcing |

Other systemd distributions with Docker and cryptsetup may work, but can break on upgrade without notice.

Rediacc's encrypted storage needs the `btrfs` kernel module. The stock RHEL 10 kernel ships without it, so Rocky Linux 10, AlmaLinux 10 and RHEL 10 cannot be servers. Oracle Linux 10 can, because its Unbreakable Enterprise Kernel (UEK) includes btrfs.

### Oracle Linux 10: enable Landlock

Landlock is built into UEK but is missing from the default boot list, and repository shells and transfers need it. Add it, then reboot:

```bash
sudo grubby --update-kernel=ALL --args="lsm=$(cat /sys/kernel/security/lsm),landlock"
```

### Security policies

Setup installs no custom SELinux policy or AppArmor profile. Repository containers run under the host's default container policy on every supported OS. The one exception is a container labelled for checkpoint and restore, which runs without AppArmor confinement. Hosts that need stricter container confinement must configure it before deploying. See [Rules of Rediacc](/en/docs/rules-of-rediacc) and [Troubleshooting](/en/docs/troubleshooting) for denials during setup.

### Account and resources

- A user with `sudo` rights, preferably passwordless
- The workstation's public key in `~/.ssh/authorized_keys`
- At least 20 GB of free disk, more for larger workloads
- Internet access to pull Docker images, or a private registry

### Installed by setup

`rdc machine setup` installs Docker, containerd, cryptsetup and the `renet` binary. None of them needs manual installation. With `--offline`, Docker and its tools must already be present.

**More than one machine.** One server is enough to start. Growing past it takes up to four steps, each optional:

1. **One server.** `rdc machine setup` creates a local datastore, a file-backed btrfs filesystem on the server's own disk. See [Datastores](/en/docs/setup-datastore).
2. **Several servers.** `rdc repo push <repo> --to <machine>` copies a repository to another server, and `rdc repo migrate <repo> --to <machine>` moves it there while it keeps running. See [Machine-to-Machine Copies](/en/docs/backup-restore-machine-copy) and [Migrate a repository](/en/docs/repositories-migrate).
3. **Shared storage.** A datastore on an external Ceph cluster spreads its data over many disks and machines. One machine holds it at a time, and `rdc datastore attach <datastore> --to <machine>` moves it to another, so a failed machine's storage can be taken over (`--force` fences a holder that did not give it up cleanly). See [Use Ceph for shared storage](/en/docs/setup-datastore#use-ceph-for-shared-storage).
4. **Clusters.** `rdc cluster create` builds a Kubernetes (k3s) cluster. With its volumes on Ceph, `rdc cluster fork` and `rdc cluster migrate` copy or move a whole running cluster to other machines on the same Ceph storage. See [Kubernetes](/en/docs/kubernetes) and [Kubernetes clusters](/en/docs/kubernetes-clusters).

Each machine in a cluster uses one floating license. See [Machine Slots and Clusters](/en/docs/subscription-licensing-slots#clusters).

## Local virtual machines

Testing deployments locally with `rdc ops` needs KVM on Linux or QEMU on macOS. See [Experimental VMs](/en/docs/experimental-vms).

## Related

- [Installation](/en/docs/installation)
- [Machine Setup](/en/docs/setup)
- [Quick Start](/en/docs/quick-start)
- [Limits & Quotas](/en/docs/limits) and [Subscription & Licensing](/en/docs/subscription-licensing) for plan machine limits
