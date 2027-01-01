---
title: Systemkrav
description: Understøttede platforme til arbejdsstationer og servere, der kører Rediacc.
category: Guides
tags:
  - getting-started
subcategory: setup
order: 0
language: da
sourceHash: "cee47c05d74450cd"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Systemkrav

Der indgår to maskiner: en arbejdsstation, der kører CLI'en `rdc`, og en eller flere servere, der hoster repositories. Arbejdsstationen styrer serverne over SSH, så kravene til de to sider er forskellige.

## Arbejdsstation

| Platform | Minimum |
|----------|---------|
| macOS | 12 (Monterey), Intel eller Apple Silicon |
| Linux x86_64 | glibc 2.31 eller nyere (Ubuntu 20.04, Debian 11, Fedora 34 eller nyere) |
| Windows | 10, via PowerShell-installationsprogrammet |

Arbejdsstationen skal også have et SSH-nøglepar og netværksadgang til hver servers SSH-port (22 som standard). Alpine 3.19+ og Arch Linux kan også installere CLI'en, men ikke bruges som servere. Se [Installation](/da/docs/installation).

## Server

Serveren kører Rediaccs agent som root. Den holder hvert repository krypteret og giver hvert af dem sin egen isolerede Docker-daemon. Se [CLI'en og serveragenten](/da/docs/cli-and-server-agent) om, hvilket værktøj der kører hvor.

### Understøttede operativsystemer

Fem distributioner testes ved hver pull request og er de eneste understøttede. Alle kører på `x86_64`.

| OS | Version | Kerne | Obligatorisk adgangskontrol |
|----|---------|--------|--------------------------|
| Ubuntu | 24.04 LTS (anbefalet) | 6.8 | AppArmor |
| Debian | 13 | 6.12 | AppArmor tilgængelig |
| Fedora | 43 | 6.12 | SELinux enforcing |
| openSUSE Leap | 16.0 | 6.4+ | AppArmor |
| Oracle Linux | 10, med UEK | UEK | SELinux enforcing |

Andre systemd-distributioner med Docker virker måske, men kan gå i stykker ved en opgradering uden varsel.

Rediaccs krypterede lagring kræver et lagringsmodul i kernen, som standardkernen i RHEL 10 ikke leverer, så Rocky Linux 10, AlmaLinux 10 og RHEL 10 kan ikke bruges som servere. Oracle Linux 10 kan, fordi dens Unbreakable Enterprise Kernel (UEK) indeholder det.

### Oracle Linux 10: aktivér Landlock

Landlock er indbygget i UEK, men mangler på standardlisten ved opstart, og shells og overførsler for repositories har brug for det. Tilføj det, og genstart:

```bash
sudo grubby --update-kernel=ALL --args="lsm=$(cat /sys/kernel/security/lsm),landlock"
```

### Sikkerhedspolitikker

Opsætningen installerer ingen egen SELinux-politik eller AppArmor-profil. Containere i repositories kører under værtens standardpolitik for containere på alle understøttede operativsystemer. En tjeneste er kun uden for AppArmor-profilen, når dens compose-fil angiver `security_opt: [apparmor=unconfined]`. Værter, der kræver strengere begrænsning af containere, skal konfigurere det før udrulningen. Se [Reglerne for Rediacc](/da/docs/rules-of-rediacc) og [Fejlfinding](/da/docs/troubleshooting) ved afvisninger under opsætningen.

### Konto og ressourcer

- En bruger med `sudo`-rettigheder, helst uden adgangskode
- Arbejdsstationens offentlige nøgle i `~/.ssh/authorized_keys`
- Mindst 20 GB ledig diskplads, mere til større workloads
- Internetadgang til at hente Docker-images, eller et privat registry

### Installeres af opsætningen

`rdc machine setup` installerer Docker, containerd, værktøjerne til diskkryptering og Rediaccs agent. Ingen af dem skal installeres manuelt. Med `--offline` skal Docker og dets værktøjer allerede være til stede.

**Mere end én maskine.** Én server er nok til at begynde med. Vil du videre derfra, sker det i op til fire trin, som alle er valgfrie:

1. **Én server.** `rdc machine setup` opretter en lokal datastore på serverens egen disk. Se [Datastores](/da/docs/setup-datastore).
2. **Flere servere.** `rdc repo push <repo> --to <machine>` kopierer et repository til en anden server, og `rdc repo migrate <repo> --to <machine>` flytter det dertil med kun et kort stop. Se [Kopier mellem maskiner](/da/docs/backup-restore-machine-copy) og [Migrer et repository](/da/docs/repositories-migrate).
3. **Delt lager.** En datastore på en ekstern Ceph-klynge fordeler sine data over mange diske og maskiner. Én maskine har den ad gangen, og `rdc datastore attach <datastore> --to <machine>` flytter den til en anden, så lageret fra en fejlet maskine kan overtages (`--force` afskærer en indehaver, der ikke gav slip på den korrekt). Se [Brug Ceph som delt lager](/da/docs/setup-datastore#use-ceph-for-shared-storage).
4. **Klynger.** `rdc cluster create` bygger en Kubernetes-klynge (k3s). Med dens volumener på Ceph kopierer eller flytter `rdc cluster fork` og `rdc cluster migrate` en hel kørende klynge til andre maskiner på det samme Ceph-lager. Se [Kubernetes](/da/docs/kubernetes) og [Kubernetes-klynger](/da/docs/kubernetes-clusters).

Hver node i en klynge tæller som én maskine. Se [Maskiner og klynger](/da/docs/subscription-licensing-slots#clusters).

## Lokale virtuelle maskiner

Lokal test af udrulninger med `rdc ops` kræver KVM på Linux eller QEMU på macOS. Se [Eksperimentelle VM'er](/da/docs/experimental-vms).

## Relateret

- [Installation](/da/docs/installation)
- [Opsætning af maskiner](/da/docs/setup)
- [Hurtig start](/da/docs/quick-start)
- [Grænser og kvoter](/da/docs/limits) og [Abonnement og licenser](/da/docs/subscription-licensing) om planernes grænser for maskiner
