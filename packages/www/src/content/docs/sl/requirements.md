---
title: Zahteve
description: Podprte platforme delovnih postaj in strežnikov za poganjanje Rediacc.
category: Guides
tags:
  - getting-started
subcategory: setup
order: 0
language: sl
sourceHash: "cee47c05d74450cd"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Zahteve

Potrebna sta dva stroja: delovna postaja, na kateri teče CLI `rdc`, in en ali več strežnikov, ki gostijo repozitorije. Delovna postaja strežnike upravlja prek SSH, zato se zahteve na obeh straneh razlikujejo.

## Delovna postaja

| Platforma | Najmanj |
|----------|---------|
| macOS | 12 (Monterey), Intel ali Apple Silicon |
| Linux x86_64 | glibc 2.31 ali novejši (Ubuntu 20.04, Debian 11, Fedora 34 ali novejši) |
| Windows | 10, prek namestitvenega programa PowerShell |

Delovna postaja potrebuje tudi par ključev SSH in omrežni dostop do vrat SSH vsakega strežnika (privzeto 22). Na Alpine 3.19+ in Arch Linux je CLI prav tako mogoče namestiti, ne moreta pa biti strežnika. Glejte [Namestitev](/sl/docs/installation).

## Strežnik

Na strežniku teče agent Rediacc kot root. Vsak repozitorij hrani šifriran in vsakemu dodeli lasten izoliran demon Docker. Katero orodje teče kje, opisuje [CLI in agent na strežniku](/sl/docs/cli-and-server-agent).

### Podprti operacijski sistemi

Pet distribucij se preizkuša ob vsaki zahtevi za združitev (pull request) in samo te so podprte. Vse tečejo na `x86_64`.

| OS | Različica | Jedro | Obvezni nadzor dostopa |
|----|---------|--------|--------------------------|
| Ubuntu | 24.04 LTS (priporočeno) | 6.8 | AppArmor |
| Debian | 13 | 6.12 | AppArmor na voljo |
| Fedora | 43 | 6.12 | SELinux enforcing |
| openSUSE Leap | 16.0 | 6.4+ | AppArmor |
| Oracle Linux | 10, z UEK | UEK | SELinux enforcing |

Druge distribucije s systemd in Docker lahko delujejo, vendar se lahko ob nadgradnji brez opozorila pokvarijo.

Šifrirana shramba Rediacc potrebuje modul jedra za shrambo, ki ga običajno jedro RHEL 10 ne vsebuje, zato Rocky Linux 10, AlmaLinux 10 in RHEL 10 ne morejo biti strežniki. Oracle Linux 10 je lahko, ker ga njegovo jedro Unbreakable Enterprise Kernel (UEK) vsebuje.

### Oracle Linux 10: omogočite Landlock

Landlock je vgrajen v UEK, vendar ga ni na privzetem zagonskem seznamu, lupine repozitorijev in prenosi pa ga potrebujejo. Dodajte ga in nato znova zaženite strežnik:

```bash
sudo grubby --update-kernel=ALL --args="lsm=$(cat /sys/kernel/security/lsm),landlock"
```

### Varnostni pravilniki

Priprava stroja ne namesti lastnega pravilnika SELinux ali profila AppArmor. Vsebniki repozitorijev na vsakem podprtem OS tečejo po privzetem pravilniku gostitelja za vsebnike. Storitev teče brez omejitve s profilom AppArmor samo takrat, ko njena datoteka compose navaja `security_opt: [apparmor=unconfined]`. Na gostiteljih, ki potrebujejo strožjo omejitev vsebnikov, jo morate nastaviti pred uvedbo. Za zavrnitve med pripravo glejte [Pravila Rediacc](/sl/docs/rules-of-rediacc) in [Odpravljanje težav](/sl/docs/troubleshooting).

### Uporabniški račun in viri

- Uporabnik s pravicami `sudo`, po možnosti brez gesla
- Javni ključ delovne postaje v `~/.ssh/authorized_keys`
- Vsaj 20 GB prostega prostora na disku, za večje delovne obremenitve več
- Dostop do interneta za prenos slik Docker ali zasebni register

### Namesti priprava stroja

`rdc machine setup` namesti Docker, containerd, orodja za šifriranje diskov in agenta Rediacc. Nobenega od njih ni treba nameščati ročno. Z `--offline` morajo biti Docker in njegova orodja že prisotni.

**Več kot en stroj.** Za začetek zadostuje en strežnik. Rast prek tega poteka v največ štirih korakih, vsak je neobvezen:

1. **En strežnik.** `rdc machine setup` ustvari lokalno shrambo podatkov na lastnem disku strežnika. Glejte [Shrambe podatkov](/sl/docs/setup-datastore).
2. **Več strežnikov.** `rdc repo push <repo> --to <machine>` kopira repozitorij na drug strežnik, `rdc repo migrate <repo> --to <machine>` pa ga tja preseli samo s kratko prekinitvijo. Glejte [Kopije med stroji](/sl/docs/backup-restore-machine-copy) in [Selitev repozitorija](/sl/docs/repositories-migrate).
3. **Skupna shramba.** Shramba podatkov na zunanji gruči Ceph svoje podatke razporedi po številnih diskih in strojih. Naenkrat jo ima en stroj, `rdc datastore attach <datastore> --to <machine>` pa jo premakne na drugega, tako da je mogoče prevzeti shrambo okvarjenega stroja (`--force` odreže imetnika, ki je ni pravilno sprostil). Glejte [Uporaba Ceph za skupno shrambo](/sl/docs/setup-datastore#use-ceph-for-shared-storage).
4. **Gruče.** `rdc cluster create` zgradi gručo Kubernetes (k3s). Če so njeni nosilci na Ceph, `rdc cluster fork` in `rdc cluster migrate` kopirata ali premakneta celotno delujočo gručo na druge stroje z isto shrambo Ceph. Glejte [Kubernetes](/sl/docs/kubernetes) in [Gruče Kubernetes](/sl/docs/kubernetes-clusters).

Vsako vozlišče gruče šteje kot en stroj. Glejte [Stroji in gruče](/sl/docs/subscription-licensing-slots#clusters).

## Lokalni virtualni stroji

Za lokalno preizkušanje uvedb z `rdc ops` potrebujete KVM v sistemu Linux ali QEMU v sistemu macOS. Glejte [Poskusni virtualni stroji](/sl/docs/experimental-vms).

## Povezane strani

- [Namestitev](/sl/docs/installation)
- [Nastavitev stroja](/sl/docs/setup)
- [Hitri začetek](/sl/docs/quick-start)
- [Omejitve in kvote](/sl/docs/limits) ter [Naročnina in licenciranje](/sl/docs/subscription-licensing) za omejitve strojev po paketih
