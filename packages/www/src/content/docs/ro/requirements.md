---
title: Cerințe
description: Platformele de stații de lucru și de servere acceptate pentru rularea Rediacc.
category: Guides
tags:
  - getting-started
subcategory: setup
order: 0
language: ro
sourceHash: "cee47c05d74450cd"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Cerințe

Sunt implicate două calculatoare: o stație de lucru care rulează CLI `rdc` și unul sau mai multe servere care găzduiesc depozite. Stația de lucru comandă serverele prin SSH, așa că cerințele diferă de o parte și de alta.

## Stația de lucru

| Platformă | Minim |
|----------|---------|
| macOS | 12 (Monterey), Intel sau Apple Silicon |
| Linux x86_64 | glibc 2.31 sau mai nou (Ubuntu 20.04, Debian 11, Fedora 34 sau mai nou) |
| Windows | 10, prin programul de instalare PowerShell |

Stația de lucru mai are nevoie de o pereche de chei SSH și de acces prin rețea la portul SSH al fiecărui server (implicit 22). Alpine 3.19+ și Arch Linux pot instala și ele CLI-ul, dar nu pot fi servere. Vedeți [Instalare](/ro/docs/installation).

## Server

Serverul rulează agentul Rediacc ca root. Acesta păstrează fiecare depozit criptat și îi dă fiecăruia propriul daemon Docker izolat. Pentru a afla unde rulează fiecare instrument, vedeți [CLI și agentul de pe server](/ro/docs/cli-and-server-agent).

### Sisteme de operare acceptate

Cinci distribuții sunt testate la fiecare pull request și sunt singurele acceptate. Toate rulează pe `x86_64`.

| Sistem de operare | Versiune | Kernel | Control obligatoriu al accesului |
|----|---------|--------|--------------------------|
| Ubuntu | 24.04 LTS (recomandat) | 6.8 | AppArmor |
| Debian | 13 | 6.12 | AppArmor disponibil |
| Fedora | 43 | 6.12 | SELinux în mod enforcing |
| openSUSE Leap | 16.0 | 6.4+ | AppArmor |
| Oracle Linux | 10, cu UEK | UEK | SELinux în mod enforcing |

Alte distribuții cu systemd și Docker pot funcționa, dar se pot strica la actualizare fără avertisment.

Stocarea criptată Rediacc are nevoie de un modul de kernel pentru stocare pe care kernelul standard RHEL 10 nu îl include, deci Rocky Linux 10, AlmaLinux 10 și RHEL 10 nu pot fi servere. Oracle Linux 10 poate, deoarece Unbreakable Enterprise Kernel (UEK) îl include.

### Oracle Linux 10: activarea Landlock

Landlock este inclus în UEK, dar lipsește din lista implicită de la pornire, iar shellurile și transferurile depozitelor au nevoie de el. Adăugați-l, apoi reporniți:

```bash
sudo grubby --update-kernel=ALL --args="lsm=$(cat /sys/kernel/security/lsm),landlock"
```

### Politici de securitate

Configurarea nu instalează nicio politică SELinux și niciun profil AppArmor personalizat. Containerele depozitelor rulează sub politica implicită de containere a gazdei pe toate sistemele de operare acceptate. Un serviciu iese de sub profilul AppArmor numai atunci când fișierul său compose specifică `security_opt: [apparmor=unconfined]`. Gazdele care au nevoie de o izolare mai strictă a containerelor trebuie să o configureze înainte de implementare. Vedeți [Regulile Rediacc](/ro/docs/rules-of-rediacc) și [Depanare](/ro/docs/troubleshooting) pentru refuzurile apărute în timpul configurării.

### Cont și resurse

- Un utilizator cu drepturi `sudo`, de preferat fără parolă
- Cheia publică a stației de lucru în `~/.ssh/authorized_keys`
- Cel puțin 20 GB de spațiu liber pe disc, mai mult pentru sarcini de lucru mari
- Acces la internet pentru descărcarea imaginilor Docker sau un registru privat

### Ce instalează configurarea

`rdc machine setup` instalează Docker, containerd, instrumentele de criptare a discului și agentul Rediacc. Niciunul nu trebuie instalat manual. Cu `--offline`, Docker și instrumentele lui trebuie să fie deja prezente.

**Mai multe sisteme.** Un server este suficient pentru început. Extinderea dincolo de el presupune până la patru pași, fiecare opțional:

1. **Un server.** `rdc machine setup` creează un datastore local pe discul propriu al serverului. Vedeți [Datastore-uri](/ro/docs/setup-datastore).
2. **Mai multe servere.** `rdc repo push <repo> --to <machine>` copiază un depozit pe alt server, iar `rdc repo migrate <repo> --to <machine>` îl mută acolo cu doar o scurtă oprire. Vedeți [Copii între sisteme](/ro/docs/backup-restore-machine-copy) și [Migrarea unui depozit](/ro/docs/repositories-migrate).
3. **Stocare partajată.** Un datastore pe un cluster Ceph extern își distribuie datele pe multe discuri și sisteme. Un singur sistem îl deține la un moment dat, iar `rdc datastore attach <datastore> --to <machine>` îl mută pe altul, astfel încât stocarea unui sistem defect poate fi preluată (`--force` izolează un deținător care nu a cedat-o corect). Vedeți [Folosirea Ceph pentru stocare partajată](/ro/docs/setup-datastore#use-ceph-for-shared-storage).
4. **Clustere.** `rdc cluster create` construiește un cluster Kubernetes (k3s). Cu volumele pe Ceph, `rdc cluster fork` și `rdc cluster migrate` copiază sau mută un cluster întreg aflat în funcțiune pe alte sisteme care folosesc aceeași stocare Ceph. Vedeți [Kubernetes](/ro/docs/kubernetes) și [Clustere Kubernetes](/ro/docs/kubernetes-clusters).

Fiecare nod de cluster contează ca un sistem. Vedeți [Sisteme și clustere](/ro/docs/subscription-licensing-slots#clusters).

## Mașini virtuale locale

Testarea locală a implementărilor cu `rdc ops` are nevoie de KVM pe Linux sau de QEMU pe macOS. Vedeți [Mașini virtuale experimentale](/ro/docs/experimental-vms).

## Pagini conexe

- [Instalare](/ro/docs/installation)
- [Configurarea sistemului](/ro/docs/setup)
- [Ghidul de pornire rapidă](/ro/docs/quick-start)
- [Limite și cote](/ro/docs/limits) și [Abonament și licențiere](/ro/docs/subscription-licensing) pentru limitele de sisteme ale planurilor
