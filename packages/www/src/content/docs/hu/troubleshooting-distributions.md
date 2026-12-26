---
title: "Hibaelhárítás: disztribúciók"
description: "Javítsa a SELinux- és AppArmor-tiltásokat, a csomagkezelő hibáit és a hiányzó kernelmodult a támogatott kiszolgálói operációs rendszereken."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.1
language: hu
sourceHash: "7653baa98969ef41"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Hibaelhárítás: disztribúciók

A támogatott kiszolgálói operációs rendszerek: Ubuntu 24.04, Debian 13, Fedora 43, openSUSE Leap 16.0 és Oracle Linux 10 ([Követelmények](/hu/docs/requirements)). Biztonsági irányelvükben és csomagkezelőjükben térnek el. A legtöbb beállítás változtatás nélkül működik; az alábbi esetek a kivételek.

## SELinux-tiltások

A Fedora 43 és az Oracle Linux 10 a SELinuxot kényszerítő (enforcing) módban futtatja. A beállítás nem telepít egyéni irányelvet. Ha a beállítás hozzáférés-megtagadással hiúsul meg, keresse meg a tiltásokat az auditnaplóban:

```bash
sudo ausearch -m AVC -ts recent | head -40
```

Ha egy tiltás fájlútvonalat nevez meg, a SELinux kikapcsolása helyett címkézze újra a `restorecon -v /path` paranccsal. Ha ideiglenesen szeretné megállapítani, hogy a SELinux okozza-e a hibát, futtassa a `sudo setenforce 0` parancsot, majd a `sudo setenforce 1` parancsot, miután az újracímkézés bevált.

## AppArmor-tiltások

Az Ubuntu 24.04 és az openSUSE Leap 16.0 AppArmort futtat. Ha a rendszer blokkol egy konténert, keresse meg a tiltást:

```bash
dmesg | grep -i apparmor
sudo aa-status
```

Az a szolgáltatás, amelyet a profil blokkol, megadhatja a compose-fájljában a `security_opt: [apparmor=unconfined]` beállítást. Ekkor e védelem nélkül fut, ezért csak ott tegye ezt, ahol más nem segít. Lásd: [A Rediacc szabályai](/hu/docs/rules-of-rediacc).

## Csomagkezelő-hibák

| Operációs rendszer | Hiba | Javítás |
|---|---|---|
| Ubuntu, Debian | `File has unexpected size ... Mirror sync in progress?` | Egy gyorsítótár rövid ideig le van maradva. Körülbelül 15 másodperc múlva futtassa újra az `apt-get update` parancsot |
| Fedora, Oracle Linux | `nothing provides rediacc-cli` | Elavult tárolómetaadat. Futtassa a `sudo dnf clean all && sudo dnf makecache` parancsot |
| openSUSE | `Repository 'rediacc' needs to be refreshed.` | Futtassa egyszer a `sudo zypper refresh rediacc` parancsot |

## Hiányzik egy kernelmodul

RHEL 10, Rocky Linux 10 és AlmaLinux 10 rendszeren az `rdc machine setup` olyan üzenettel áll le, amely tartalmazza a `failed to load` és a `module` szöveget. Hiányzik egy kernelmodul, amelyre a Rediaccnak a tárhelyéhez szüksége van.

A gyári RHEL 10 kernel e modul nélkül érkezik, ami a disztribúció döntése, nem a Rediacc hibája. Használjon helyette Oracle Linux 10-et: az alapértelmezett Unbreakable Enterprise Kernel tartalmazza. Lásd: [Követelmények](/hu/docs/requirements).

## Kapcsolódó oldalak

- [Hibaelhárítás](/hu/docs/troubleshooting)
- [Követelmények](/hu/docs/requirements)
