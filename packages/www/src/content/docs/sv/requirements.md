---
title: Systemkrav
description: Arbetsstationer och serverplattformar som stöds för att köra Rediacc.
category: Guides
tags:
  - getting-started
subcategory: setup
order: 0
language: sv
sourceHash: "cee47c05d74450cd"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Systemkrav

Två maskiner är inblandade: en arbetsstation som kör CLI:t `rdc` och en eller flera servrar som har repositoryn. Arbetsstationen styr servrarna över SSH, så kraven skiljer sig mellan de två sidorna.

## Arbetsstation

| Plattform | Minimum |
|----------|---------|
| macOS | 12 (Monterey), Intel eller Apple Silicon |
| Linux x86_64 | glibc 2.31 eller senare (Ubuntu 20.04, Debian 11, Fedora 34 eller nyare) |
| Windows | 10, via PowerShell-installationsprogrammet |

Arbetsstationen behöver dessutom ett SSH-nyckelpar och nätverksåtkomst till SSH-porten på varje server (22 som standard). Alpine 3.19+ och Arch Linux kan också installera CLI:t, men inte vara servrar. Se [Installation](/sv/docs/installation).

## Server

Servern kör Rediacc-agenten som root. Den håller varje repository krypterat och ger vart och ett en egen isolerad Docker-daemon. Vilket verktyg som körs var beskrivs i [CLI:t och serveragenten](/sv/docs/cli-and-server-agent).

### Operativsystem som stöds

Fem distributioner testas vid varje pull request och är de enda som stöds. Alla körs på `x86_64`.

| OS | Version | Kärna | Obligatorisk åtkomstkontroll (MAC) |
|----|---------|--------|--------------------------|
| Ubuntu | 24.04 LTS (rekommenderas) | 6.8 | AppArmor |
| Debian | 13 | 6.12 | AppArmor tillgängligt |
| Fedora | 43 | 6.12 | SELinux enforcing |
| openSUSE Leap | 16.0 | 6.4+ | AppArmor |
| Oracle Linux | 10, med UEK | UEK | SELinux enforcing |

Andra systemd-distributioner med Docker kan fungera, men kan sluta fungera vid en uppgradering utan förvarning.

Rediaccs krypterade lagring behöver en lagringsmodul i kärnan som standardkärnan i RHEL 10 inte levererar, så Rocky Linux 10, AlmaLinux 10 och RHEL 10 kan inte vara servrar. Oracle Linux 10 kan det, eftersom dess Unbreakable Enterprise Kernel (UEK) har modulen.

### Oracle Linux 10: aktivera Landlock

Landlock är inbyggt i UEK men saknas i standardlistan vid uppstart, och repositoryskal och överföringar behöver det. Lägg till det och starta sedan om:

```bash
sudo grubby --update-kernel=ALL --args="lsm=$(cat /sys/kernel/security/lsm),landlock"
```

### Säkerhetspolicyer

Installationen lägger inte in någon egen SELinux-policy eller AppArmor-profil. Containrarna i ett repository körs under värdens standardpolicy för containrar på alla operativsystem som stöds. En tjänst undantas från AppArmor-profilen bara när dess compose-fil anger `security_opt: [apparmor=unconfined]`. Värdar som behöver strängare begränsning av containrar måste konfigurera det före driftsättning. Se [Rediaccs regler](/sv/docs/rules-of-rediacc) och [Felsökning](/sv/docs/troubleshooting) om nekad åtkomst under installationen.

### Konto och resurser

- En användare med `sudo`-rättigheter, helst utan lösenord
- Arbetsstationens publika nyckel i `~/.ssh/authorized_keys`
- Minst 20 GB ledigt diskutrymme, mer för större arbetslaster
- Internetåtkomst för att hämta Docker-avbildningar, eller ett privat register

### Det här installeras automatiskt

`rdc machine setup` installerar Docker, containerd, verktygen för diskkryptering och Rediacc-agenten. Inget av det behöver installeras för hand. Med `--offline` måste Docker och dess verktyg redan finnas.

**Mer än en maskin.** En server räcker för att börja. Därifrån kan du växa i upp till fyra steg, alla valfria:

1. **En server.** `rdc machine setup` skapar ett lokalt datalager på serverns egen disk. Se [Datalager](/sv/docs/setup-datastore).
2. **Flera servrar.** `rdc repo push <repo> --to <machine>` kopierar ett repository till en annan server, och `rdc repo migrate <repo> --to <machine>` flyttar det dit med bara ett kort stopp. Se [Kopior mellan maskiner](/sv/docs/backup-restore-machine-copy) och [Migrera ett repository](/sv/docs/repositories-migrate).
3. **Delad lagring.** Ett datalager på ett externt Ceph-kluster sprider sina data över många diskar och maskiner. En maskin i taget har det, och `rdc datastore attach <datastore> --to <machine>` flyttar det till en annan, så att lagringen från en trasig maskin kan tas över (`--force` stänger ute en innehavare som inte lämnade ifrån sig det på ett korrekt sätt). Se [Använd Ceph för delad lagring](/sv/docs/setup-datastore#use-ceph-for-shared-storage).
4. **Kluster.** `rdc cluster create` bygger ett Kubernetes-kluster (k3s). Med klustrets volymer på Ceph kopierar eller flyttar `rdc cluster fork` och `rdc cluster migrate` ett helt körande kluster till andra maskiner på samma Ceph-lagring. Se [Kubernetes](/sv/docs/kubernetes) och [Kubernetes-kluster](/sv/docs/kubernetes-clusters).

Varje nod i ett kluster räknas som en maskin. Se [Maskiner och kluster](/sv/docs/subscription-licensing-slots#clusters).

## Lokala virtuella maskiner

För att testa driftsättningar lokalt med `rdc ops` krävs KVM på Linux eller QEMU på macOS. Se [Experimentella virtuella maskiner](/sv/docs/experimental-vms).

## Relaterat

- [Installation](/sv/docs/installation)
- [Konfigurera en maskin](/sv/docs/setup)
- [Snabbstart](/sv/docs/quick-start)
- [Gränser och kvoter](/sv/docs/limits) och [Abonnemang och licensiering](/sv/docs/subscription-licensing) om planernas gränser för maskiner
