---
title: Támogatott rendszerek és ellenőrzőpont-korlátok
description: "Támogatott operációs rendszerek és kernelkövetelmények."
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: hu
sourceHash: "a19b6b4d82c5a57e"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Támogatott rendszerek és ellenőrzőpont-korlátok

A távoli gépeken az alábbi, CI-ben tesztelt rendszerek egyikének és **6.1-es vagy újabb** kernelnek kell futnia. A beállítás a régebbi kerneleket egyértelmű hibával elutasítja. A lista megegyezik a [Követelmények](/hu/docs/requirements) oldallal.

## Támogatott operációs rendszerek

| Operációs rendszer | Minimális verzió | Alapértelmezett kernel |
|---|---|---|
| Ubuntu | 24.04 LTS (ajánlott) | 6.8 |
| Debian | 13 (Trixie) | 6.12 |
| Fedora | 43 | 6.12 |
| openSUSE Leap | 16.0 | 6.4+ |
| Oracle Linux | 10 (UEK) | UEK 7+ |

A 6.1-es kernel olyan tárolási fejlesztéseket hoz, amelyek a nagy datastore-oknál számítanak, és szükséges az adattárakat elválasztó hálózati elkülönítéshez. A Rocky Linux 10 és a RHEL 10 nem támogatott, mert az alapkernelük egy, a Rediacc számára szükséges tárolási modul nélkül érkezik. Az Oracle Linux 10 azért működik, mert az Unbreakable Enterprise Kernel tartalmazza.

Mind az öt rendszer biztosítja a Rediacc számára szükséges kernelfunkciókat, a cgroups v2-t is beleértve. A Landlock kötelező: a Rediacc elutasítja az adattárkulccsal futó shelleket és átviteleket, ha a sandbox-ellenőrzés nem jelzi elérhetőnek. Négy rendszer alapértelmezés szerint engedélyezi a Landlockot. Az Oracle Linux 10 esetében hozzá kell adni a rendszerindítási `lsm=` listához. Lásd: [Követelmények](/hu/docs/requirements).

## Az ellenőrzőpont és a visszaállítás korlátai

A `--checkpoint` kapcsolót ez a verzió nem fogadja el. Az alkalmazás a saját lemezéről indul. Azt, hogy ez mit jelent egy alkalmazás számára, a következő oldal írja le: [Az élő átköltöztetés szabályai](/hu/docs/rules-of-rediacc-criu).

## Kapcsolódó oldalak

- [Követelmények](/hu/docs/requirements)
- [Korlátok és kvóták](/hu/docs/limits)
