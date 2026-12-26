---
title: Požadavky
description: Podporované platformy pracovních stanic a serverů pro provoz Rediacc.
category: Guides
tags:
  - getting-started
subcategory: setup
order: 0
language: cs
sourceHash: "cee47c05d74450cd"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Požadavky

Potřebujete dva druhy strojů: pracovní stanici, na které běží CLI `rdc`, a jeden nebo více serverů, které hostují repozitáře. Pracovní stanice ovládá servery přes SSH, takže požadavky na obou stranách se liší.

## Pracovní stanice

| Platforma | Minimum |
|----------|---------|
| macOS | 12 (Monterey), Intel nebo Apple Silicon |
| Linux x86_64 | glibc 2.31 nebo novější (Ubuntu 20.04, Debian 11, Fedora 34 nebo novější) |
| Windows | 10, pomocí instalátoru pro PowerShell |

Pracovní stanice také potřebuje pár klíčů SSH a síťový přístup k portu SSH každého serveru (ve výchozím nastavení 22). CLI lze nainstalovat i na Alpine 3.19+ a Arch Linux, ale tyto systémy nemohou sloužit jako servery. Viz [Instalace](/cs/docs/installation).

## Server

Na serveru běží agent Rediacc jako root. Každý repozitář udržuje zašifrovaný a dává mu vlastního izolovaného démona Dockeru. Který nástroj běží kde, popisuje [CLI a serverový agent](/cs/docs/cli-and-server-agent).

### Podporované operační systémy

Pět distribucí se testuje při každém pull requestu a jen ty jsou podporované. Všechny běží na `x86_64`.

| OS | Verze | Jádro | Povinné řízení přístupu |
|----|---------|--------|--------------------------|
| Ubuntu | 24.04 LTS (doporučeno) | 6.8 | AppArmor |
| Debian | 13 | 6.12 | AppArmor k dispozici |
| Fedora | 43 | 6.12 | SELinux v režimu enforcing |
| openSUSE Leap | 16.0 | 6.4+ | AppArmor |
| Oracle Linux | 10, s UEK | UEK | SELinux v režimu enforcing |

Jiné distribuce se systemd a Dockerem mohou fungovat, ale po aktualizaci mohou bez upozornění přestat fungovat.

Šifrované úložiště Rediacc potřebuje modul jádra pro úložiště, který standardní jádro RHEL 10 neobsahuje, takže Rocky Linux 10, AlmaLinux 10 a RHEL 10 nemohou být servery. Oracle Linux 10 může, protože jeho Unbreakable Enterprise Kernel (UEK) ho obsahuje.

### Oracle Linux 10: zapnutí Landlock

Landlock je v UEK zabudovaný, ale chybí ve výchozím seznamu při startu, a shelly a přenosy repozitářů ho potřebují. Přidejte ho a restartujte:

```bash
sudo grubby --update-kernel=ALL --args="lsm=$(cat /sys/kernel/security/lsm),landlock"
```

### Bezpečnostní pravidla

Nastavení stroje neinstaluje žádné vlastní zásady SELinux ani profil AppArmor. Kontejnery repozitářů běží na všech podporovaných systémech pod výchozími zásadami hostitele pro kontejnery. Služba přestane podléhat profilu AppArmor jen tehdy, když její soubor compose uvádí `security_opt: [apparmor=unconfined]`. Pokud hostitel potřebuje přísnější omezení kontejnerů, musíte ho nastavit před nasazením. Odmítnutí během nastavení popisují [Pravidla Rediacc](/cs/docs/rules-of-rediacc) a [Řešení potíží](/cs/docs/troubleshooting).

### Účet a prostředky

- Uživatel s právy `sudo`, nejlépe bez hesla
- Veřejný klíč pracovní stanice v `~/.ssh/authorized_keys`
- Alespoň 20 GB volného místa na disku, pro větší úlohy víc
- Přístup k internetu pro stahování obrazů Docker, nebo soukromý registr

### Co se nainstaluje při nastavení stroje

`rdc machine setup` nainstaluje Docker, containerd, nástroje pro šifrování disků a agenta Rediacc. Nic z toho nemusíte instalovat ručně. S `--offline` musí být Docker a jeho nástroje už nainstalované.

**Více než jeden stroj.** Na začátek stačí jeden server. Rozšiřování má až čtyři kroky a každý je volitelný:

1. **Jeden server.** `rdc machine setup` vytvoří místní datové úložiště na vlastním disku serveru. Viz [Datová úložiště](/cs/docs/setup-datastore).
2. **Několik serverů.** `rdc repo push <repo> --to <machine>` zkopíruje repozitář na jiný server a `rdc repo migrate <repo> --to <machine>` ho tam přesune jen s krátkou odstávkou. Viz [Kopie mezi stroji](/cs/docs/backup-restore-machine-copy) a [Migrace repozitáře](/cs/docs/repositories-migrate).
3. **Sdílené úložiště.** Datové úložiště na externím clusteru Ceph rozkládá data na mnoho disků a strojů. V jednu chvíli ho drží jeden stroj a `rdc datastore attach <datastore> --to <machine>` ho přesune na jiný, takže lze převzít úložiště porouchaného stroje (`--force` odřízne držitele, který se ho nevzdal čistě). Viz [Ceph jako sdílené úložiště](/cs/docs/setup-datastore#use-ceph-for-shared-storage).
4. **Clustery.** `rdc cluster create` vytvoří cluster Kubernetes (k3s). Když má svazky na Cephu, `rdc cluster fork` a `rdc cluster migrate` zkopírují nebo přesunou celý běžící cluster na jiné stroje se stejným úložištěm Ceph. Viz [Kubernetes](/cs/docs/kubernetes) a [Clustery Kubernetes](/cs/docs/kubernetes-clusters).

Každý uzel clusteru se počítá jako jeden stroj. Viz [Stroje a clustery](/cs/docs/subscription-licensing-slots#clusters).

## Místní virtuální stroje

K místnímu testování nasazení pomocí `rdc ops` je potřeba KVM na Linuxu nebo QEMU na macOS. Viz [Experimentální virtuální stroje](/cs/docs/experimental-vms).

## Související

- [Instalace](/cs/docs/installation)
- [Nastavení stroje](/cs/docs/setup)
- [Rychlý start](/cs/docs/quick-start)
- [Limity a kvóty](/cs/docs/limits) a [Předplatné a licencování](/cs/docs/subscription-licensing) pro limity počtu strojů v tarifech
