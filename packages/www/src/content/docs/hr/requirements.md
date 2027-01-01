---
title: Zahtjevi
description: Podržane platforme radnih stanica i poslužitelja za pokretanje sustava Rediacc.
category: Guides
tags:
  - getting-started
subcategory: setup
order: 0
language: hr
sourceHash: "cee47c05d74450cd"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Zahtjevi

Sudjeluju dva stroja: radna stanica na kojoj radi `rdc` CLI i jedan ili više poslužitelja koji hostiraju repozitorije. Radna stanica upravlja poslužiteljima preko SSH-a, pa se zahtjevi na svakoj strani razlikuju.

## Radna stanica

| Platforma | Minimum |
|----------|---------|
| macOS | 12 (Monterey), Intel ili Apple Silicon |
| Linux x86_64 | glibc 2.31 ili noviji (Ubuntu 20.04, Debian 11, Fedora 34 ili novije) |
| Windows | 10, putem instalacijskog programa za PowerShell |

Radnoj stanici potrebni su i par SSH ključeva te mrežni pristup SSH portu svakog poslužitelja (zadano 22). Alpine 3.19+ i Arch Linux također mogu instalirati CLI, ali ne i služiti kao poslužitelji. Pogledajte [Instalacija](/hr/docs/installation).

## Poslužitelj

Poslužitelj pokreće Rediacc agent kao root. Agent svaki repozitorij čuva šifriranim i svakome daje vlastiti izolirani Docker daemon. Koji alat radi gdje, objašnjava stranica [CLI i agent na poslužitelju](/hr/docs/cli-and-server-agent).

### Podržani operacijski sustavi

Pet distribucija testira se na svakom pull requestu i samo su one podržane. Sve rade na `x86_64`.

| OS | Verzija | Jezgra | Obavezna kontrola pristupa |
|----|---------|--------|--------------------------|
| Ubuntu | 24.04 LTS (preporučeno) | 6.8 | AppArmor |
| Debian | 13 | 6.12 | AppArmor dostupan |
| Fedora | 43 | 6.12 | SELinux enforcing |
| openSUSE Leap | 16.0 | 6.4+ | AppArmor |
| Oracle Linux | 10, s UEK-om | UEK | SELinux enforcing |

Druge distribucije sa sustavima systemd i Docker možda će raditi, ali se pri nadogradnji mogu pokvariti bez upozorenja.

Za šifriranu pohranu sustava Rediacc potreban je modul jezgre koji standardna jezgra sustava RHEL 10 ne sadrži, pa Rocky Linux 10, AlmaLinux 10 i RHEL 10 ne mogu biti poslužitelji. Oracle Linux 10 može, jer ga njegova jezgra Unbreakable Enterprise Kernel (UEK) sadrži.

### Oracle Linux 10: omogućite Landlock

Landlock je ugrađen u UEK, ali ga nema na zadanom popisu pri pokretanju sustava, a potreban je ljuskama repozitorija i prijenosima. Dodajte ga, a zatim ponovno pokrenite stroj:

```bash
sudo grubby --update-kernel=ALL --args="lsm=$(cat /sys/kernel/security/lsm),landlock"
```

### Sigurnosna pravila

Postavljanje ne instalira vlastito SELinux pravilo ni AppArmor profil. Spremnici repozitorija na svakom podržanom OS-u rade prema zadanom pravilu hosta za spremnike. Usluga izlazi iz AppArmor profila samo kada njezina compose datoteka navodi `security_opt: [apparmor=unconfined]`. Hostovi kojima treba stroža izolacija spremnika moraju je konfigurirati prije postavljanja. Za odbijanja tijekom postavljanja pogledajte [Pravila za Rediacc](/hr/docs/rules-of-rediacc) i [Rješavanje problema](/hr/docs/troubleshooting).

### Korisnički račun i resursi

- Korisnik s pravima `sudo`, po mogućnosti bez lozinke
- Javni ključ radne stanice u `~/.ssh/authorized_keys`
- Najmanje 20 GB slobodnog diska, više za veća radna opterećenja
- Pristup internetu za preuzimanje Docker slika ili privatni registar

### Što instalira postavljanje

`rdc machine setup` instalira Docker, containerd, alate za šifriranje diska i Rediacc agent. Ništa od toga ne morate instalirati ručno. Uz `--offline` Docker i njegovi alati moraju već biti prisutni.

**Više od jednog stroja.** Za početak je dovoljan jedan poslužitelj. Proširiti se možete u najviše četiri koraka, a svaki je neobavezan:

1. **Jedan poslužitelj.** `rdc machine setup` stvara lokalno spremište podataka na vlastitom disku poslužitelja. Pogledajte [Spremišta podataka](/hr/docs/setup-datastore).
2. **Nekoliko poslužitelja.** `rdc repo push <repo> --to <machine>` kopira repozitorij na drugi poslužitelj, a `rdc repo migrate <repo> --to <machine>` premješta ga onamo uz samo kratak prekid rada. Pogledajte [Kopije između strojeva](/hr/docs/backup-restore-machine-copy) i [Premještanje repozitorija](/hr/docs/repositories-migrate).
3. **Dijeljena pohrana.** Spremište podataka na vanjskom Ceph klasteru raspoređuje podatke na mnogo diskova i strojeva. Istodobno ga drži jedan stroj, a `rdc datastore attach <datastore> --to <machine>` premješta ga na drugi, pa se pohrana stroja koji je zakazao može preuzeti (`--force` izolira držatelja koji je nije uredno prepustio). Pogledajte [Ceph za dijeljenu pohranu](/hr/docs/setup-datastore#use-ceph-for-shared-storage).
4. **Klasteri.** `rdc cluster create` gradi Kubernetes (k3s) klaster. Kad su njegovi volumeni na sustavu Ceph, `rdc cluster fork` i `rdc cluster migrate` kopiraju ili premještaju cijeli pokrenuti klaster na druge strojeve na istoj Ceph pohrani. Pogledajte [Kubernetes](/hr/docs/kubernetes) i [Kubernetes klasteri](/hr/docs/kubernetes-clusters).

Svaki čvor klastera broji se kao jedan stroj. Pogledajte [Strojevi i klasteri](/hr/docs/subscription-licensing-slots#clusters).

## Lokalni virtualni strojevi

Za lokalno testiranje postavljanja naredbom `rdc ops` potreban je KVM na sustavu Linux ili QEMU na sustavu macOS. Pogledajte [Eksperimentalni virtualni strojevi](/hr/docs/experimental-vms).

## Povezano

- [Instalacija](/hr/docs/installation)
- [Postavljanje stroja](/hr/docs/setup)
- [Brzi početak](/hr/docs/quick-start)
- [Ograničenja i kvote](/hr/docs/limits) i [Pretplata i licenciranje](/hr/docs/subscription-licensing) za ograničenja broja strojeva po paketima
