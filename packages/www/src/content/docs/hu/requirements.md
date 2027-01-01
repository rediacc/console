---
title: Követelmények
description: A Rediacc futtatásához támogatott munkaállomás- és kiszolgálóplatformok.
category: Guides
tags:
  - getting-started
subcategory: setup
order: 0
language: hu
sourceHash: "cee47c05d74450cd"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Követelmények

Két gép vesz részt a folyamatban: egy munkaállomás, amely az `rdc` CLI-t futtatja, és egy vagy több kiszolgáló, amely az adattárakat tárolja. A munkaállomás SSH-n keresztül vezérli a kiszolgálókat, ezért a két oldal követelményei eltérnek.

## Munkaállomás

| Platform | Minimum |
|----------|---------|
| macOS | 12 (Monterey), Intel vagy Apple Silicon |
| Linux x86_64 | glibc 2.31 vagy újabb (Ubuntu 20.04, Debian 11, Fedora 34 vagy újabb) |
| Windows | 10, a PowerShell telepítőn keresztül |

A munkaállomáson szükség van egy SSH-kulcspárra és hálózati hozzáférésre minden kiszolgáló SSH-portjához (alapértelmezés szerint 22). A CLI Alpine 3.19+ és Arch Linux rendszerre is telepíthető, de ezek kiszolgálóként nem használhatók. Lásd [Telepítés](/hu/docs/installation).

## Kiszolgáló

A kiszolgáló a Rediacc ügynököt root felhasználóként futtatja. Minden adattárat titkosítva tart, és mindegyiknek saját, elkülönített Docker-démont ad. Arról, hogy melyik eszköz hol fut, lásd [A CLI és a kiszolgálón futó ügynök](/hu/docs/cli-and-server-agent).

### Támogatott operációs rendszerek

Öt disztribúciót tesztelünk minden pull requestnél, és csak ezek támogatottak. Mindegyik `x86_64` architektúrán fut.

| Operációs rendszer | Verzió | Kernel | Kötelező hozzáférés-szabályozás |
|----|---------|--------|--------------------------|
| Ubuntu | 24.04 LTS (ajánlott) | 6.8 | AppArmor |
| Debian | 13 | 6.12 | AppArmor elérhető |
| Fedora | 43 | 6.12 | SELinux enforcing módban |
| openSUSE Leap | 16.0 | 6.4+ | AppArmor |
| Oracle Linux | 10, UEK-kel | UEK | SELinux enforcing módban |

Más, systemd alapú, Dockerrel rendelkező disztribúciók is működhetnek, de frissítéskor figyelmeztetés nélkül elromolhatnak.

A Rediacc titkosított tárhelyéhez olyan tárolási kernelmodul kell, amelyet a gyári RHEL 10 kernel nem tartalmaz, ezért a Rocky Linux 10, az AlmaLinux 10 és a RHEL 10 nem lehet kiszolgáló. Az Oracle Linux 10 lehet, mert az Unbreakable Enterprise Kernel (UEK) tartalmazza.

### Oracle Linux 10: a Landlock bekapcsolása

A Landlock be van építve az UEK-be, de hiányzik az alapértelmezett indítási listából, pedig az adattárak shelljeinek és átviteleinek szükségük van rá. Adja hozzá, majd indítsa újra a gépet:

```bash
sudo grubby --update-kernel=ALL --args="lsm=$(cat /sys/kernel/security/lsm),landlock"
```

### Biztonsági irányelvek

A beállítás nem telepít egyéni SELinux-irányelvet vagy AppArmor-profilt. Az adattárak konténerei minden támogatott operációs rendszeren a gazdagép alapértelmezett konténerirányelve alatt futnak. Egy szolgáltatás csak akkor kerül ki az AppArmor-profil alól, ha a compose-fájlja megadja a `security_opt: [apparmor=unconfined]` beállítást. Ahol szigorúbb konténerkorlátozás kell, azt a telepítés előtt kell beállítani. A beállítás közbeni elutasításokról lásd [A Rediacc szabályai](/hu/docs/rules-of-rediacc) és [Hibaelhárítás](/hu/docs/troubleshooting).

### Fiók és erőforrások

- `sudo` jogosultságú felhasználó, lehetőleg jelszókérés nélkül
- A munkaállomás nyilvános kulcsa a `~/.ssh/authorized_keys` fájlban
- Legalább 20 GB szabad lemezterület, nagyobb munkaterhelésekhez több
- Internet-hozzáférés a Docker-lemezképek letöltéséhez, vagy privát registry

### A beállítás által telepített elemek

Az `rdc machine setup` telepíti a Dockert, a containerdet, a lemeztitkosítási eszközöket és a Rediacc ügynököt. Egyiket sem kell kézzel telepíteni. Az `--offline` kapcsoló esetén a Dockernek és eszközeinek már jelen kell lenniük.

**Egynél több gép.** Induláshoz egy kiszolgáló elég. A továbblépés legfeljebb négy lépésből áll, mindegyik választható:

1. **Egy kiszolgáló.** Az `rdc machine setup` helyi datastore-t hoz létre a kiszolgáló saját lemezén. Lásd [Datastore-ok](/hu/docs/setup-datastore).
2. **Több kiszolgáló.** Az `rdc repo push <repo> --to <machine>` átmásol egy adattárat egy másik kiszolgálóra, az `rdc repo migrate <repo> --to <machine>` pedig csak rövid leállással költözteti át. Lásd [Gépek közötti másolás](/hu/docs/backup-restore-machine-copy) és [Adattár átköltöztetése](/hu/docs/repositories-migrate).
3. **Megosztott tárhely.** Egy külső Ceph-fürtön lévő datastore sok lemezre és gépre osztja szét az adatait. Egyszerre egy gép tartja, az `rdc datastore attach <datastore> --to <machine>` pedig átadja egy másiknak, így egy meghibásodott gép tárhelye átvehető (a `--force` kizárja azt a birtokost, amely nem adta át rendesen). Lásd [Ceph használata megosztott tárhelyként](/hu/docs/setup-datastore#use-ceph-for-shared-storage).
4. **Fürtök.** Az `rdc cluster create` Kubernetes (k3s) fürtöt épít. Ha a kötetei Ceph-en vannak, az `rdc cluster fork` és az `rdc cluster migrate` egy egész futó fürtöt másol vagy költöztet át ugyanazon a Ceph-tárhelyen lévő más gépekre. Lásd [Kubernetes](/hu/docs/kubernetes) és [Kubernetes-fürtök](/hu/docs/kubernetes-clusters).

Minden fürtcsomópont egy gépnek számít. Lásd [Gépek és fürtök](/hu/docs/subscription-licensing-slots#clusters).

## Helyi virtuális gépek

A telepítések helyi tesztelése az `rdc ops` paranccsal Linuxon KVM-et, macOS-en QEMU-t igényel. Lásd [Kísérleti virtuális gépek](/hu/docs/experimental-vms).

## Kapcsolódó oldalak

- [Telepítés](/hu/docs/installation)
- [Gép beállítása](/hu/docs/setup)
- [Gyors kezdés](/hu/docs/quick-start)
- A csomagok gépkorlátairól: [Korlátok és kvóták](/hu/docs/limits) és [Előfizetés és licencelés](/hu/docs/subscription-licensing)
