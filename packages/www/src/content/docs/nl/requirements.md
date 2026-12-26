---
title: Vereisten
description: Ondersteunde platforms voor werkstations en servers om Rediacc te draaien.
category: Guides
tags:
  - getting-started
subcategory: setup
order: 0
language: nl
sourceHash: "cee47c05d74450cd"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Vereisten

Er zijn twee soorten machines betrokken: een werkstation dat de CLI `rdc` draait en een of meer servers die repository's hosten. Het werkstation stuurt de servers aan via SSH, dus de vereisten verschillen per kant.

## Werkstation

| Platform | Minimum |
|----------|---------|
| macOS | 12 (Monterey), Intel of Apple Silicon |
| Linux x86_64 | glibc 2.31 of nieuwer (Ubuntu 20.04, Debian 11, Fedora 34 of nieuwer) |
| Windows | 10, via het installatieprogramma voor PowerShell |

Het werkstation heeft ook een SSH-sleutelpaar nodig en netwerktoegang tot de SSH-poort van elke server (standaard 22). Op Alpine 3.19+ en Arch Linux kunt u de CLI ook installeren, maar deze systemen werken niet als server. Zie [Installatie](/nl/docs/installation).

## Server

De server draait de Rediacc-agent als root. Die houdt elke repository versleuteld en geeft elke repository een eigen geïsoleerde Docker-daemon. Zie [De CLI en de serveragent](/nl/docs/cli-and-server-agent) voor welke tool waar draait.

### Ondersteunde besturingssystemen

Vijf distributies worden bij elke pull request getest en zijn de enige die worden ondersteund. Ze draaien allemaal op `x86_64`.

| Besturingssysteem | Versie | Kernel | Verplichte toegangscontrole |
|----|---------|--------|--------------------------|
| Ubuntu | 24.04 LTS (aanbevolen) | 6.8 | AppArmor |
| Debian | 13 | 6.12 | AppArmor beschikbaar |
| Fedora | 43 | 6.12 | SELinux enforcing |
| openSUSE Leap | 16.0 | 6.4+ | AppArmor |
| Oracle Linux | 10, met UEK | UEK | SELinux enforcing |

Andere distributies met systemd en Docker kunnen werken, maar kunnen bij een upgrade zonder waarschuwing stukgaan.

De versleutelde opslag van Rediacc heeft een opslagmodule in de kernel nodig die niet in de standaardkernel van RHEL 10 zit. Daarom kunnen Rocky Linux 10, AlmaLinux 10 en RHEL 10 geen server zijn. Oracle Linux 10 kan dat wel, omdat de Unbreakable Enterprise Kernel (UEK) de module bevat.

### Oracle Linux 10: Landlock inschakelen

Landlock is in UEK ingebouwd, maar ontbreekt in de standaardlijst bij het opstarten, en shells en overdrachten van repository's hebben het nodig. Voeg het toe en start opnieuw op:

```bash
sudo grubby --update-kernel=ALL --args="lsm=$(cat /sys/kernel/security/lsm),landlock"
```

### Beveiligingsbeleid

De installatie voegt geen aangepast SELinux-beleid of AppArmor-profiel toe. Containers van repository's draaien op elk ondersteund besturingssysteem onder het standaard containerbeleid van de host. Een dienst valt alleen buiten het AppArmor-profiel als zijn compose-bestand `security_opt: [apparmor=unconfined]` noemt. Hosts die een strengere beperking van containers nodig hebben, moeten die vóór het deployen configureren. Zie [Regels van Rediacc](/nl/docs/rules-of-rediacc) en [Problemen oplossen](/nl/docs/troubleshooting) bij weigeringen tijdens de installatie.

### Account en resources

- Een gebruiker met `sudo`-rechten, bij voorkeur zonder wachtwoord
- De openbare sleutel van het werkstation in `~/.ssh/authorized_keys`
- Minstens 20 GB vrije schijfruimte, meer voor grotere workloads
- Internettoegang om Docker-images op te halen, of een privéregistry

### Geïnstalleerd door de installatie

`rdc machine setup` installeert Docker, containerd, de tools voor schijfversleuteling en de Rediacc-agent. Geen ervan hoeft met de hand te worden geïnstalleerd. Met `--offline` moeten Docker en de bijbehorende tools al aanwezig zijn.

**Meer dan één machine.** Eén server is genoeg om te beginnen. Verder groeien gaat in maximaal vier stappen, elk optioneel:

1. **Eén server.** `rdc machine setup` maakt een lokale datastore op de eigen schijf van de server. Zie [Datastores](/nl/docs/setup-datastore).
2. **Meerdere servers.** `rdc repo push <repo> --to <machine>` kopieert een repository naar een andere server, en `rdc repo migrate <repo> --to <machine>` verplaatst die daarheen met maar een korte onderbreking. Zie [Kopieën van machine naar machine](/nl/docs/backup-restore-machine-copy) en [Een repository migreren](/nl/docs/repositories-migrate).
3. **Gedeelde opslag.** Een datastore op een extern Ceph-cluster verdeelt de gegevens over veel schijven en machines. Slechts één machine tegelijk heeft de datastore in gebruik, en `rdc datastore attach <datastore> --to <machine>` verplaatst die naar een andere, zodat de opslag van een uitgevallen machine kan worden overgenomen (`--force` sluit een machine uit die de datastore niet netjes heeft vrijgegeven). Zie [Ceph gebruiken voor gedeelde opslag](/nl/docs/setup-datastore#use-ceph-for-shared-storage).
4. **Clusters.** `rdc cluster create` bouwt een Kubernetes-cluster (k3s). Met de volumes op Ceph kopiëren of verplaatsen `rdc cluster fork` en `rdc cluster migrate` een heel draaiend cluster naar andere machines op dezelfde Ceph-opslag. Zie [Kubernetes](/nl/docs/kubernetes) en [Kubernetes-clusters](/nl/docs/kubernetes-clusters).

Elke node van een cluster telt als één machine. Zie [Machines en clusters](/nl/docs/subscription-licensing-slots#clusters).

## Lokale virtuele machines

Deployments lokaal testen met `rdc ops` vereist KVM op Linux of QEMU op macOS. Zie [Experimentele VM's](/nl/docs/experimental-vms).

## Gerelateerd

- [Installatie](/nl/docs/installation)
- [Machine instellen](/nl/docs/setup)
- [Snel aan de slag](/nl/docs/quick-start)
- [Limieten en quota](/nl/docs/limits) en [Abonnement en licenties](/nl/docs/subscription-licensing) voor de machinelimieten per abonnement
