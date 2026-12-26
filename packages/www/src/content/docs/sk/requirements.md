---
title: Požiadavky
description: Podporované platformy pracovných staníc a serverov na prevádzku Rediacc.
category: Guides
tags:
  - getting-started
subcategory: setup
order: 0
language: sk
sourceHash: "cee47c05d74450cd"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Požiadavky

Potrebujete dva typy strojov: pracovnú stanicu, na ktorej beží CLI `rdc`, a jeden alebo viac serverov, na ktorých sú repozitáre. Pracovná stanica ovláda servery cez SSH, preto sa požiadavky na každej strane líšia.

## Pracovná stanica

| Platforma | Minimum |
|----------|---------|
| macOS | 12 (Monterey), Intel alebo Apple Silicon |
| Linux x86_64 | glibc 2.31 alebo novší (Ubuntu 20.04, Debian 11, Fedora 34 alebo novšie) |
| Windows | 10, cez inštalátor PowerShell |

Pracovná stanica potrebuje aj pár kľúčov SSH a sieťový prístup k portu SSH každého servera (predvolene 22). CLI sa dá nainštalovať aj na Alpine 3.19+ a Arch Linux, tie však nemôžu slúžiť ako servery. Pozrite si stránku [Inštalácia](/sk/docs/installation).

## Server

Na serveri beží agent Rediacc ako root. Každý repozitár udržiava zašifrovaný a dáva mu vlastného izolovaného démona Docker. Ktorý nástroj kde beží, opisuje [CLI a serverový agent](/sk/docs/cli-and-server-agent).

### Podporované operačné systémy

Päť distribúcií sa testuje pri každej požiadavke na zlúčenie (pull request) a iba tieto sú podporované. Všetky bežia na `x86_64`.

| OS | Verzia | Jadro | Povinné riadenie prístupu |
|----|---------|--------|--------------------------|
| Ubuntu | 24.04 LTS (odporúčaná) | 6.8 | AppArmor |
| Debian | 13 | 6.12 | AppArmor k dispozícii |
| Fedora | 43 | 6.12 | SELinux v režime enforcing |
| openSUSE Leap | 16.0 | 6.4+ | AppArmor |
| Oracle Linux | 10, s UEK | UEK | SELinux v režime enforcing |

Iné distribúcie so systemd a Dockerom môžu fungovať, ale po aktualizácii sa môžu bez upozornenia pokaziť.

Šifrované úložisko Rediacc potrebuje úložný modul jadra, ktorý štandardné jadro RHEL 10 neobsahuje, preto Rocky Linux 10, AlmaLinux 10 a RHEL 10 nemôžu byť servermi. Oracle Linux 10 môže, pretože jeho Unbreakable Enterprise Kernel (UEK) ho obsahuje.

### Oracle Linux 10: zapnutie Landlock

Landlock je súčasťou UEK, ale chýba v predvolenom zozname pri štarte a shelly a prenosy repozitárov ho potrebujú. Pridajte ho a potom reštartujte:

```bash
sudo grubby --update-kernel=ALL --args="lsm=$(cat /sys/kernel/security/lsm),landlock"
```

### Bezpečnostné politiky

Nastavenie stroja nepridáva žiadnu vlastnú politiku SELinux ani profil AppArmor. Kontajnery repozitárov bežia na každom podporovanom OS pod predvolenou kontajnerovou politikou hostiteľa. Služba prestane podliehať profilu AppArmor len vtedy, keď jej súbor compose uvádza `security_opt: [apparmor=unconfined]`. Hostitelia, ktorí potrebujú prísnejšie obmedzenie kontajnerov, ho musia nastaviť pred nasadením. Pri zamietnutiach počas nastavenia pozrite si stránky [Pravidlá Rediacc](/sk/docs/rules-of-rediacc) a [Riešenie problémov](/sk/docs/troubleshooting).

### Účet a zdroje

- Používateľ s právami `sudo`, najlepšie bez hesla
- Verejný kľúč pracovnej stanice v `~/.ssh/authorized_keys`
- Aspoň 20 GB voľného miesta na disku, pre väčšie záťaže viac
- Prístup na internet na sťahovanie obrazov Docker alebo súkromný register

### Čo nainštaluje nastavenie stroja

`rdc machine setup` nainštaluje Docker, containerd, nástroje na šifrovanie disku a agenta Rediacc. Nič z toho netreba inštalovať ručne. S prepínačom `--offline` už musia byť Docker a jeho nástroje prítomné.

**Viac ako jeden stroj.** Na začiatok stačí jeden server. Ďalší rast má až štyri voliteľné kroky:

1. **Jeden server.** `rdc machine setup` vytvorí lokálne dátové úložisko na disku samotného servera. Pozrite si stránku [Dátové úložiská](/sk/docs/setup-datastore).
2. **Viacero serverov.** `rdc repo push <repo> --to <machine>` skopíruje repozitár na iný server a `rdc repo migrate <repo> --to <machine>` ho tam presunie iba s krátkym zastavením. Pozrite si stránky [Kópie medzi strojmi](/sk/docs/backup-restore-machine-copy) a [Migrácia repozitára](/sk/docs/repositories-migrate).
3. **Zdieľané úložisko.** Dátové úložisko na externom klastri Ceph rozkladá údaje na veľa diskov a strojov. V danom čase ho používa jeden stroj a `rdc datastore attach <datastore> --to <machine>` ho presunie na iný, takže úložisko zlyhaného stroja možno prevziať (`--force` odreže stroj, ktorý ho riadne neuvoľnil). Pozrite si časť [Ceph ako zdieľané úložisko](/sk/docs/setup-datastore#use-ceph-for-shared-storage).
4. **Klastre.** `rdc cluster create` vytvorí klaster Kubernetes (k3s). Ak má zväzky na úložisku Ceph, `rdc cluster fork` a `rdc cluster migrate` skopírujú alebo presunú celý bežiaci klaster na iné stroje s tým istým úložiskom Ceph. Pozrite si stránky [Kubernetes](/sk/docs/kubernetes) a [Klastre Kubernetes](/sk/docs/kubernetes-clusters).

Každý uzol klastra sa počíta ako jeden stroj. Pozrite si časť [Stroje a klastre](/sk/docs/subscription-licensing-slots#clusters).

## Lokálne virtuálne stroje

Na lokálne testovanie nasadení cez `rdc ops` treba KVM na Linuxe alebo QEMU na macOS. Pozrite si stránku [Experimentálne VM](/sk/docs/experimental-vms).

## Súvisiace

- [Inštalácia](/sk/docs/installation)
- [Nastavenie stroja](/sk/docs/setup)
- [Rýchly štart](/sk/docs/quick-start)
- [Limity a kvóty](/sk/docs/limits) a [Predplatné a licencovanie](/sk/docs/subscription-licensing) pre limity strojov v balíkoch
